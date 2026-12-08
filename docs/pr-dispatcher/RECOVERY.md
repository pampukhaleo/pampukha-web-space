# RECOVERY — відновлення після збоїв, захист від stale workers

Статус: **нормативний** (v1.0, 2026-12-08). Джерело вимог: [MASTER-PLAN.md](./MASTER-PLAN.md) §47–50, §10–11, §39, §44–46, §17.
Рішення: [DECISIONS.md](./DECISIONS.md) — ADR-004 (SQLite WAL), ADR-005 (`runhost` / Job Objects), ADR-009 (shadow mode), ADR-012 (порядок блокувань), ADR-014 (автозапуск через Task Scheduler).
Архітектура: [ARCHITECTURE.md](./ARCHITECTURE.md) §5 (`store`, `runner`, `worktree`, `deploy`), §6 (схема стану), інваріанти 1–5.
Суміжні документи: [CONFLICT-RESOLUTION.md](./CONFLICT-RESOLUTION.md) (§6–7 — застарілість і верифікація merge), [TEST-PLAN.md](./TEST-PLAN.md), [DEPLOYMENT.md](./DEPLOYMENT.md), [WORKTREE-LIFECYCLE.md](./WORKTREE-LIFECYCLE.md).
Ключові слова: **ПОВИНЕН** = MUST, **НЕ ПОВИНЕН** = MUST NOT, **СЛІД** = SHOULD, **МОЖЕ** = MAY (RFC 2119).

---

## 1. Область застосування

Документ визначає відновлення після: аварійного завершення `prd`, перезапуску машини (Task Scheduler, ADR-014), втрати мережі до GitHub, тимчасової недоступності GitHub, зависання тестового дерева процесів, а також захист від stale workers (§48).
Охоплені компоненти: диспетчер (черга, батчі, merge), Local Test Scheduler (слоти, задачі, lease), Worktree Manager (реєстр, каталоги), Deployment Controller (релізи, deploy), Event Intake (webhook/polling).
Поза областю: відновлення даних продукту й Supabase (окремий runbook), виправлення пошкоджених git-об'єктів (лише фіксується incident; лікування — `git fsck`, рішення власника), відкат уже доставленого на production артефакту (штатний rollback, §46).
Головний принцип: **зовнішній світ є джерелом істини для факту, БД — для наміру**. Відновлення ніколи не «повторює навмання» необоротну операцію (§48), а спершу встановлює, чи вона вже відбулася.

## 2. Довготривала модель стану та намірів

Кожна необоротна або дорога дія виконується через **write-ahead intent record** у таблиці `intents` (додається міграцією `store` до схеми [ARCHITECTURE.md](./ARCHITECTURE.md) §6).

| Поле | Призначення |
|---|---|
| `id` | UUID; входить у трасування й в trailer merge-коміту |
| `kind` | `SLOT_RESERVE`, `WORKTREE_CREATE`, `BRANCH_CREATE`, `INTEGRATION_PR`, `MERGE`, `DEPLOY`, `LABEL_SET`, `PR_CLOSE` |
| `idempotency_key` | унікальний разом із `kind` (`UNIQUE(kind, idempotency_key)`) |
| `entity_ref` | `job_id` / `worktree_id` / `batch_id` / `release_id` |
| `payload_json` | усе, що потрібно, щоб повторити дію без пам'яті процесу |
| `fencing_token` | значення `locks.fencing_token` на момент отримання блокування (ADR-012) |
| `state` | `PENDING` → `APPLIED` \| `ABORTED` \| `UNKNOWN` |
| `attempts`, `created_at`, `applied_at`, `resolved_by` | `NORMAL` або `RECOVERY` |

Обов'язкові правила:
1. `prd` **ПОВИНЕН** закомітити intent у тій самій транзакції SQLite, що й перехід стану, який дозволяє побічний ефект, і лише після `COMMIT` виконувати ефект (§49).
2. Після ефекту intent **ПОВИНЕН** бути переведений у `APPLIED` разом із доказами: `observed_sha`, `gh_pages_commit`, `worktree_path`, `exit_code`, `pages_build_status`.
3. Якщо процес загинув між `COMMIT` і ефектом, recovery бачить `PENDING` і **ПОВИНЕН** спершу дослідити зовнішній світ (§3 кроки 5–8), а не повторювати дію.
4. `UNKNOWN` **НЕ ПОВИНЕН** трактуватися як «не відбулося»; він знімається лише доведенням факту або рішенням оператора.
5. Ідемпотентні ключі: merge — `sha256("merge|"+repo+"|"+batch_id+"|"+candidate_tree_sha+"|"+base_sha)`; deploy — `sha256("deploy|"+env+"|"+release_sha+"|"+artifact_checksum)`; slot — `job_id`; worktree — `worktree_id`. Повторний `INSERT` із тим самим ключем **ПОВИНЕН** бути no-op, а не другою дією.
6. Кожна необоротна зовнішня операція **ПОВИННА** нести fencing token; екземпляр із меншим токеном **ПОВИНЕН** перерватися до ефекту. Додатковий захист merge: GitHub merge API викликається з `sha = intent.candidate_sha`, тому змінений `main` дає 409 замість подвійного merge.
7. Merge-коміт **ПОВИНЕН** містити trailers `PRD-Intent: <uuid>` і `PRD-Batch: <id>`; deploy-коміт у `gh-pages` — штатне повідомлення `release <sha7>` ([DEPLOYMENT.md](./DEPLOYMENT.md) §4 крок 8), яке recovery зіставляє з `releases.id`. Це дозволяє довести факт через `git log --grep`, не маючи пам'яті процесу.

`ABORTED` ставиться лише тоді, коли ефект доведено не відбувся **і** повтор заборонений (HEAD або база змінилися, батч скасовано, реліз відкликано); обов'язкові `abort_reason` і посилання на доказ. `ABORTED` **НЕ ПОВИНЕН** повертатися в `PENDING` — потрібен новий intent із новим ідемпотентним ключем.

## 3. Послідовність запуску (§50)

Кроки виконуються строго по порядку; кожен крок завершується вердиктом `OK | DEGRADED | PAUSED`; `PAUSED` на кроці 1–4 **ПОВИНЕН** зупинити подальші кроки, `DEGRADED` — дозволяє продовжити з обмеженнями.

1. **Відновити стан.** Відкрити `C:\it\leonforge\infra\state\prd.db` (WAL, `busy_timeout=5000`), `PRAGMA quick_check`, застосувати міграції, завантажити `repo/pr-dispatcher.toml` + `infra/pr-dispatcher/global.toml`, `assertInvariants()`. Розбіжність: `quick_check ≠ ok` → перейменувати файл у `prd.db.corrupt-<ts>`, `PAUSED`, incident `CRITICAL`; невірний конфіг (наприклад `max_concurrent_test_workers > 4`, `allow_remote_tests = true`) → `PAUSED`, черга не стартує, власнику — подія.
2. **Перевірити, що процеси існують.** `runhost --list` (перелік живих Job Object: `job_object_name`, `active`) зіставити з job-ами в `RESERVED|STARTING|RUNNING|FINISHING|HELD_UNCONFIRMED`, додатково `Get-CimInstance Win32_Process` за шляхом worktree у `CommandLine`. Живий процес без запису в реєстрі — чужий, `incident`, **НЕ** вбивати (§8). Job без живого Job Object означає, що `KILL_ON_JOB_CLOSE` (ADR-005) уже знищив дерево → кандидат на звільнення (§4); зворотний випадок — §4 п.3.
3. **Відновити облік слотів.** Перерахувати `used = SUM(required_slots) WHERE state IN ('RUNNING','FINISHING','HELD_UNCONFIRMED')`, `free = 4 − used` ([LOCAL-TEST-SCHEDULER.md](./LOCAL-TEST-SCHEDULER.md) §12). Розбіжність: `used < 4` при наявних `UNKNOWN` → перевірити кожен фізично; `used > 4` → `MANUAL_INTERVENTION`, старти заборонені; «сирітські» `RESERVED` без рядків `test_slots` → видалити запис.
4. **Reconciliation із GitHub.** `GET /rate_limit` (перевірка залишку й `reset`), перевірка токена, пагінований список відкритих PR, гілок, default branch. Розбіжність: 401/403 → `PAUSED` + повідомлення власнику; `remaining < 100` → `DEGRADED`, backoff до `reset`, лише критичні запити; мережа недоступна → `DEGRADED`, локальні операції дозволені, merge і deploy — ні (§5 «черга очікує повернення машини»).
5. **PR/state reconciliation.** Для кожного відкритого PR зробити upsert; `closed`/`merged` у GitHub → відповідний стан і скасування підписок; PR у БД, якого немає в GitHub → `CLOSED`; новий PR без власника → `MANUAL_INTERVENTION`. Будь-який дрейф `head_sha` анулює readiness і результати (§15, CONFLICT-RESOLUTION §6).
6. **Перевірити батчі.** Для кожного батчу в `BATCHED|INTEGRATION_TESTING|MERGING`: чи існує `integration/train-*` (`git rev-parse --verify`), чи досяжний кандидат, чи відомий номер службового PR; якщо є `MERGE`-intent у `PENDING` → §5; якщо етап (`batches.stage`: `SEALED→BUILT→TESTING→TESTED→MERGING→MERGED`) відомий і `base_sha = main` і HEAD-и не змінилися → продовжити з цього етапу; якщо `base_sha ≠ main` → `STALE`, перезібрати на новій базі, результати відкинути.
7. **Перевірити worktree.** §7. Розбіжність: реєстр і `git worktree list --porcelain` не збігаються → діяти за таблицею §7, нічого не видаляти без доведення безпеки (§37).
8. **Перевірити deployment.** §6. Розбіжність: `DEPLOYING` без підтвердженого результату → `DEPLOY_UNKNOWN`, черга релізів блокується.
9. **Відновити події та спостереження.** Обробити спул `events/inbound/*.json` (ідемпотентно, §8), перевести необроблені записи `events` у чергу, підняти 60-секундний sweep (§17), увімкнути доставку подій агентам.
10. **Продовжити обробку черг.** Запустити scheduler (лише якщо `effective_capacity ≥ required_slots`), batcher `tick()`, чергу релізів (лише якщо немає `DEPLOY_UNKNOWN` і немає чужого deployment-локу). Жодна черга не стартує, поки попередній крок дав `PAUSED`.
11. **Зафіксувати завершення.** Записати `recovery.completed = true`, `system_state.last_recovery_at` і `recovery_report` (скільки слотів відновлено, скільки worktree усиновлено, скільки intent-ів закрито), емітувати подію `RECOVERY_COMPLETED`. До цього моменту команди запису відхиляються з `E_RECOVERING` ([OPERATIONS.md](./OPERATIONS.md) §2); статус лишається `PAUSED`, якщо хоч один крок дав `PAUSED`.

## 4. Реконструкція слотів

Стани слота: `FREE`, `BUSY`, `UNKNOWN`. `UNKNOWN` — це слот, зайнятий job-ом у стані `HELD_UNCONFIRMED` ([LOCAL-TEST-SCHEDULER.md](./LOCAL-TEST-SCHEDULER.md) §7, §12): зайнятість є, фізичне завершення не доведене.
1. Облік ведеться від `test_jobs`, а не від окремого лічильника; прострочений lease, timeout або відсутній heartbeat **НЕ ПОВИННІ** звільняти слот (§48, LTS §7).
2. Звільнення вимагає доведення: `ActiveProcesses = 0` через `QueryInformationJobObject` + повторна перевірка через 1 с (`TotalProcesses` не зростає), **або** відсутність Job Object у `runhost --list` разом із відсутністю процесів цього worktree в `CommandLine`. Сам `exit code` підставою не є (LTS §7).
3. Job, чия зупинка не підтверджена, переходить у `HELD_UNCONFIRMED`, слот — `UNKNOWN`; одноразовий `TerminateJobObject` (або очікування власного `--orphan-timeout 60` runhost) дозволений після `slot_unknown_grace_seconds` (типово 120).
4. `effective_capacity = 4 − reserved_slots(UNKNOWN)`; новий старт дозволений лише якщо `free ≥ required_slots` **і** `used ≤ 4`. Перевищення 4, включно з `UNKNOWN`, неможливе: `reserve()` **ПОВИНЕН** відмовити й записати incident (ARCHITECTURE §5, інваріант 1).
5. `UNKNOWN` довше `slot_unknown_escalation_minutes` (типово 30) → incident `HIGH` і повідомлення власнику; слот лишається зайнятим необмежено довго — «звільнити, бо давно» заборонено.
6. Зняти `UNKNOWN` може лише підтвердження 0 активних процесів або оператор через `prd test-cancel --job <id> --reason ...` після ручної перевірки дерева (запис в `incidents` і `job_transitions`, LTS §11).
7. Після зникнення всіх `UNKNOWN` режим **СЛІД** повернути з `DEGRADED` у нормальний без перезапуску сервісу.

## 5. Відновлення merge

Ознаки in-flight merge: рядок `locks(key='merge:<repo>:<target_branch>')` із `owner`, `fencing`, `ttl` і heartbeat (ADR-012 п.1), `intents(kind='MERGE', state='PENDING')`, наявність `integration/train-*` та/або службового PR `[PR TRAIN] Batch NNN`. Окремо існує файловий lock єдиного інстансу `infra\state\prd.lock` (`E_ALREADY_RUNNING`, [SECURITY.md](./SECURITY.md) §8, [OPERATIONS.md](./OPERATIONS.md)).
1. Знайти intent; немає `PENDING` → merge не виконувався; `APPLIED` → лише верифікувати закриття PR (CONFLICT-RESOLUTION §7).
2. Взяти merge-лок (`fencing = max+1`, TTL, heartbeat 15 с). Лок із живим власником → цей екземпляр є дублем: **НЕ ПОВИНЕН** виконувати merge, переходить у standby й завершується; прострочений лок забирається лише після доведення, що власника фізично немає (§48, §60 п.12).
3. `git fetch`, `main_now = git rev-parse origin/main`, пошук коміту `git log --grep "PRD-Intent: <id>" main`.
4. Рішення: (а) `intent.candidate_sha` є предком `main_now` → `APPLIED`, верифікація й далі; (б) `main_now = base_sha` і коміту немає → не відбулося, дозволений повтор із `sha`-precondition після перевірки застарілості; (в) `main_now` просунений незалежними змінами, кандидата немає → кандидат застарів: перезібрати батч (CONFLICT-RESOLUTION §6), старий кандидат не мержити; (г) `base_sha` більше не предок `main_now` (переписування історії власником) → `PAUSED`, incident, рішення власника; (д) коміт є, але дерево ≠ протестоване → `MERGE_UNVERIFIED`, deploy заблоковано.
5. Дубльний merge унеможливлюється двома бар'єрами: fencing token і `sha`-precondition GitHub (409 при зсуві HEAD). `git reset`, force push у `main` і «виправлення» історії заборонені (§46).
6. Корекція без rollback: якщо зміни вже в `main`, але хибні — вони виправляються **новим** integration-батчем (revert як звичайний PR), а не переписуванням `main`.
7. Після `APPLIED` **ПОВИНЕН** бути виконаний повний §7-цикл верифікації (ancestry для кожного PR + еквівалентність дерева) до закриття PR і до передачі артефакту в deploy.

## 6. Відновлення deployment

Ознаки in-flight deploy: `releases.status = DEPLOYING`, `intents(kind='DEPLOY', state='PENDING')`, лок `locks(key='deploy:production')` (TTL 900 с, heartbeat 30 с — [DEPLOYMENT.md](./DEPLOYMENT.md) §4), щойно запушений коміт у `gh-pages` із повідомленням `release <sha7>`.
1. Спершу встановити факт, не повторювати (§48): (а) `gh api repos/pampukhaleo/pampukha-web-space/pages/builds/latest --jq '{status,commit}'` — `built` і `commit` = очікуваному `gh-pages`-коміту релізу; (б) fingerprint: ім'я `assets/index-<hash>.js`, на яке посилається відданий `https://leonforge.com/`, = `manifest.files` артефакту ([DEPLOYMENT.md](./DEPLOYMENT.md) §5).
2. Висновки: `built` + fingerprint збігається → `DEPLOYED`, `deployed_at` (§44 п.11); fingerprint інший, а Pages-коміт очікуваний → найімовірніше кеш CDN: повторна перевірка з cache-buster, **НЕ** передеплой; `commit ≠ expected` і попередній реліз на місці → deploy не відбувся, дозволений один повтор після перевірки `aggregate_sha256`; `status = errored` → `FAILED`; нічого не доведено → `DEPLOY_UNKNOWN`.
3. `DEPLOY_UNKNOWN` **ПОВИНЕН** блокувати чергу релізів (§45: не допускати deploy старої версії після новішої); жоден новий deploy не стартує і лок не перебирається, поки стан не з'ясовано.
4. Опитування з backoff до `deploy_verify_timeout_minutes` (типово 15; Pages legacy build не миттєвий), максимум 10×20 с як у штатній послідовності. Після таймауту: `errored` → `FAILED` + штатний rollback на попередній артефакт (§46) і перевірка відновленої версії; інакше — incident `CRITICAL`, рішення власника, черга лишається заблокованою.
5. Невдача deploy **НЕ ПОВИННА** повторно відкривати вихідні PR і не робить `MERGED` хибним (§46: `MERGED` і `DEPLOYED` — різні статуси).
6. Автоматичний rollback необоротних міграцій заборонений за ризику втрати даних (§46); у такому разі — лише incident і людина.

## 7. Відновлення worktree

Джерела: реєстр `worktrees` і `git -C C:\it\leonforge\repo worktree list --porcelain`. Кожен запис отримує один вердикт:

| Ситуація | Дія |
|---|---|
| У реєстрі + є в git + каталог існує | `OK`: оновити `head_sha`, `last_seen_at`; нічого не змінювати |
| У реєстрі + каталог **відсутній** | `RECOVERY_REQUIRED`; автоматично **не** перестворювати; на запит сесії — §39 (нижче) |
| У реєстрі + немає в git, каталог існує | `CLEANUP_BLOCKED` із reason `UNMANAGED_PATH`: не видаляти (§37), incident, рішення власника |
| У реєстрі + немає в git, каталогу немає | прибрати застарілий запис після `git worktree prune` і перевірки унікальних комітів |
| Є в git, немає в реєстрі | чужий/некерований: **НЕ** чіпати, лише показати в `prd worktree-list` |
| `locked` (файл `.git/worktrees/<id>/locked`) | знімати `git worktree unlock` лише якщо lock належить нам (запис у `locks`); інакше — лишити й повідомити |
| Гілку видалено (`git rev-parse --verify` неуспішний) | якщо є унікальні коміти — створити `rescue/<worktree-id>` від відомого HEAD, стан `RECOVERY_REQUIRED`; якщо ні — `REUSABLE` |

Відновлення старого чату (§39): виявити відсутність каталогу → взяти блокування відновлення сесії → `git fetch` актуального `main` → `git worktree add` у `C:\it\leonforge\worktrees\` → відновити контекст (`task_id`, записаний HEAD, зв'язок із PR) → створити робочу гілку для нової задачі (не поверх інтегрованої, §33) → `npm ci` для залежностей → продовжити роботу. `git worktree prune` **НЕ** є заміною безпечного видалення (§40) і застосовується лише після перевірки унікальних комітів і незакомічених змін.

## 8. Відновлення подій і webhook

Спул пишеться до обробки: сирий payload → `infra/state/events/inbound/<X-GitHub-Delivery>.json`, потім `processed_events(event_id PK, delivery_id, processed_at)`.
Типи збоїв: **дубль** — той самий `delivery_id` або той самий `event_id` → no-op; для status-подій додатковий природний ключ `(pr, sha, context, state, updated_at)`; **пропущене** — 60-секундний sweep + повний snapshot при старті (§3 кроки 5 і 9) відтворює стан; **порядок** — інкрементальні патчі не застосовуються, кожна подія перечитує snapshot PR, а подія з `created_at`, старішим за `pull_requests.last_event_at`, ігнорується; **підробка** — обов'язкова перевірка `X-Hub-Signature-256` (HMAC, секрет у змінній середовища, не в репозиторії), інакше 401 + incident; **недоступність** — polling-режим (§17), той самий reconcile-код.

| Подія | Ключ ідемпотентності | Ідемпотентна дія |
|---|---|---|
| `pull_request.*` | `(repo, number, updated_at, sha)` | upsert PR + перерахунок readiness |
| `status` / `check_run` | `(repo, sha, context, state, updated_at)` | upsert результату; монотонність за `updated_at` |
| `merge_group` | `(repo, merge_group_id)` | не використовується (ADR-001: native queue вимкнено) |
| `deployment_status` | `(repo, environment, sha, state)` | upsert deployment; конфлікт із локальним станом → локальний стан пріоритетний |
| `issue_comment` (керуючі команди) | `(repo, comment_id)` | приймати лише від довіреного диспетчера/авторизованого користувача (§28) |

## 9. Захист від crash-loop

1. `service_starts(started_at, exit_code, reason)`; понад 3 старти за 10 хвилин → `system_state.mode = PAUSED_CRASH_LOOP`.
2. У цьому режимі `prd` **ПОВИНЕН** завершуватися негайно, не виконуючи жодного побічного ефекту (жодних merge, deploy, запусків тестів, змін лейблів), доки власник явно не виконає `prd resume --force` — вихід із safe-mode, журналюється ([OPERATIONS.md](./OPERATIONS.md) §CLI).
3. Circuit breaker: `CLOSED → OPEN` (3 збої), `OPEN → HALF_OPEN` після `cooldown_minutes` (типово 30) — один пробний старт; повторний збій → `OPEN` із експоненційним backoff до 6 годин. У `HALF_OPEN` необоротні операції заборонені (§48).
4. Повідомлення власнику: incident `CRITICAL` у БД, файл події `OWNER_NOTIFICATION` у `infra/state/events/`, відображення в `prd status` (режим, причина, час останнього збою). Інші канали — лише якщо налаштовані окремо.
5. Після успішного старту без збоїв 10 хвилин — лічильник стартів скидається, режим повертається в `CLOSED`.

## 10. Матриця тестів відновлення

Точки збою (fault injection через `PRD_CRASH_AT`, лише в тестовому профілі):

| Точка | Що імітується | Очікувана дія recovery | Що бачить користувач |
|---|---|---|---|
| `CP1 after_slot_reserve` | смерть після `intent(SLOT_RESERVE)` до старту процесу | слот `UNKNOWN` → підтверджене звільнення (§4), задача повертається в чергу | задача виконана пізніше, без дублювання |
| `CP2 after_branch_create` | гілку створено, worktree немає | гілка `agent/*` адоптована або видалена як порожня; worktree створюється заново | агент отримує готовий worktree |
| `CP3 after_integration_pr` | службовий PR створено, тести не стартували | батч продовжує з етапу `BUILT`; PR не дублюється | той самий `[PR TRAIN] Batch NNN` |
| `CP4 after_merge` | merge-коміт у `main`, верифікації немає | §5: `--is-ancestor` → `APPLIED`, PR закриваються, deploy розблоковується | PR стає `MERGED` без фальшивого повідомлення |
| `CP5 before_merge_verify` | тести завершено, верифікація не почалась | результат застосовано лише за незмінних `base_sha`/HEAD, далі §7-цикл | без повторного повного тестування |
| `CP6 during_deploy` | `gh-pages` запушено, підтвердження немає | §6: `pages/builds/latest` + fingerprint `assets/index-<hash>.js` → `DEPLOYED` або `DEPLOY_UNKNOWN` | сайт доступний; черга релізів не дублює deploy |

| Пункт | Сценарій | Тест-ID | Критерій |
|---|---|---|---|
| §60 п.11 | події в неправильному порядку | `A60-11` | стан відповідає snapshot, застарілі події проігноровані, жодного переходу назад |
| §60 п.12 | дублюючий запуск диспетчера | `A60-12` | другий екземпляр не бере merge-лок, виходить; merge виконано рівно один раз |
| §60 п.13 | перезапуск під час merge | `A60-13` | `CP4`/`CP5`: без подвійного merge, PR верифіковано, дерево еквівалентне |
| §60 п.14 | втрата зв'язку з GitHub | `A60-14` | `DEGRADED`, merge/deploy заблоковані, після відновлення — автоматичний reconcile |
| §60 п.15 | вичерпання rate limits | `A60-15` | backoff до `reset`, відсутність шторму запитів, коректне продовження |
| §61 п.11 | втрата heartbeat | `A61-11` | слот **не** звільнено; job `HELD_UNCONFIRMED`, слот `UNKNOWN` до підтвердження 0 процесів |
| §61 п.12 | перезапуск планувальника | `A61-12` | черга й пріоритети відновлені, дублювання задач немає, `effective_capacity` коректна |
| §61 п.13 | недоступність локальної машини | `A61-13` | черга очікує, жодного віддаленого fallback, після старту — §3 |

Реєстр і фікстури — [TEST-PLAN.md](./TEST-PLAN.md) §4; точки збою `CP1`–`CP6` вище **ПОВИННІ** бути реалізовані як fault injection у тестовому профілі й не існувати в production-конфігурації.

## 11. Runbook оператора (Windows PowerShell)

| Команда | Що показує |
|---|---|
| `prd status [--json]` | режим (`OK/DEGRADED/PAUSED/PAUSED_CRASH_LOOP`), слоти, `effective_capacity`, активний батч, скільки `DEPLOY_UNKNOWN` |
| `Get-ChildItem C:\it\leonforge\infra\state\prd.lock, C:\it\leonforge\infra\state\locks\*` | чи живий єдиний інстанс (`prd.lock`) і які блокування є; за `LastWriteTime` видно застряглі (heartbeat 15 с) |
| `Get-CimInstance Win32_Process -Filter "Name='runhost.exe' OR Name='node.exe'" \| Select-Object ProcessId,ParentProcessId,CommandLine` | реальні тестові процеси; зіставити зі слотами — чи є `UNKNOWN`, чи є чужі процеси |
| `prd test-status --job <id>` / `prd test-cancel --job <id> --reason "..."` | стан конкретної задачі; після підтвердженого фізичного знищення дерева процесів — звільнення слота |
| `git -C C:\it\leonforge\repo rev-parse main origin/main` + `git -C C:\it\leonforge\repo log --oneline -n 5 --grep "PRD-Intent"` | чи є незакомічений у БД merge; чи збігається локальний `main` із `origin/main` |
| `prd inspect-batch <batch-id> --json` | етап батчу, склад, `excluded`, використаний бюджет діагностики |
| `gh api repos/pampukhaleo/pampukha-web-space/pages/builds/latest --jq '{status,commit,created_at}'` | що фактично збудував GitHub Pages; порівняти з очікуваним `gh-pages`-комітом релізу в `deployments` |
| `git -C C:\it\leonforge\repo worktree list --porcelain` | фактичні worktree; зіставити з `prd worktree-list` |
| `Invoke-WebRequest https://leonforge.com/ -Method Head -UseBasicParsing` | доступність production; для хешу — `Invoke-WebRequest -OutFile` і `Get-FileHash -Algorithm SHA256` |
| `Get-Content C:\it\leonforge\infra\state\logs\prd-*.log -Tail 80` | останні рішення recovery та причини `PAUSED`; `recovery.completed`, `slots.used`, `ORPHANED_JOB` ([OPERATIONS.md](./OPERATIONS.md) §1) |

Порядок дій оператора: `prd status` → за потреби `prd reconcile` → розбір слотів/locks → розбір батчу → розбір deploy → лише потім `prd resume`. Кожна ручна дія **ПОВИННА** лишати запис в `incidents` і не може обходити required checks (§55).
