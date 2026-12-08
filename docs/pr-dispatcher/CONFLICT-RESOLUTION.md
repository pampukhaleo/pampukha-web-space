# CONFLICT-RESOLUTION — конфлікти, порядок інтеграції, протокол виправлення

Статус: **нормативний** (v1.0, 2026-12-08). Джерело вимог: [MASTER-PLAN.md](./MASTER-PLAN.md) §14–23, §25, §29–31, §47–50.
Рішення: [DECISIONS.md](./DECISIONS.md) — ADR-001 (Custom Integration Queue), ADR-009 (shadow mode), ADR-011 (схема гілок), ADR-012 (порядок блокувань).
Архітектура: [ARCHITECTURE.md](./ARCHITECTURE.md) §5 — модулі `conflict` (`classify`) і `integrator` (`buildBatch`, `verifyMain`); інваріанти 1–5.
Ключові слова: **ПОВИНЕН** = MUST, **НЕ ПОВИНЕН** = MUST NOT, **СЛІД** = SHOULD, **МОЖЕ** = MAY (RFC 2119).
Терміни: *база* — `main` SHA, зафіксований при `seal()`; *префікс* — tip `integration/train-<YYYYMMDD>-<NNN>`; *кандидат* — commit батчу, що містить послідовно застосовані PR; *вердикт* — `ACCEPTED | EXCLUDED(code)`.

---

## 1. Модель конфліктів

Кожен PR у будь-який момент має **рівно один** активний `reason_code` у `pull_requests.reason_code`; історія — у `pr_transitions.reason_code`.
Пріоритет при одночасному виявленні кількох причин: `POLICY_BLOCKED` > `DEPENDENCY_BLOCKED` > `MERGE_CONFLICT` > `BATCH_CONFLICT` > `INTEGRATION_FAILURE` > `CI_INFRASTRUCTURE_FAILURE`.

| Код | Спосіб виявлення | Відповідальний | Автоматична дія | Термінальний / повторюваний |
|---|---|---|---|---|
| `MERGE_CONFLICT` | `git merge-tree --write-tree main <head>` → exit 1 (C3, §2) | агент-власник PR (§29) | виключити з батчу; стан `CONFLICT`; лейбл `train-conflict`; подія `FIX_REQUIRED` зі списком файлів | термінальний для поточного `head_sha`; повторюваний лише з новим HEAD |
| `BATCH_CONFLICT` | merge-tree префікса проти `<head>` (C4) **або** «обидва зелені окремо, червоні разом» (§31) | диспетчер (порядок), далі власник | відкласти в наступний батч; `deferred_count++`; задачу агенту не створювати, поки не вичерпано `max_deferrals` | повторюваний (переоцінка після інтеграції групи) |
| `INTEGRATION_FAILURE` | інтеграційні перевірки кандидата (P1) → non-zero на відтворюваному кроці | диспетчер (бісекція) → власник PR | `retry` ≤ `infrastructure_retry_limit`, далі split (§4) | повторюваний у межах бюджету діагностики |
| `DEPENDENCY_BLOCKED` | `depends_on` у БД + `git merge-base --is-ancestor <pred_head> main` = 1 | диспетчер / черга | поза активною чергою; `train-blocked`; перевірка кожного тику | повторюваний (знімається автоматично) |
| `POLICY_BLOCKED` | readiness §15: draft, `base≠main`, відсутній/застарілий required check, manual hold, заборонені шляхи (§57) | власник PR / власник проєкту | `train-blocked`; жодних змін коду диспетчером | повторюваний після усунення зовнішньої умови |
| `CI_INFRASTRUCTURE_FAILURE` | `runhost` exit без тестового виводу, timeout, kill Job Object, відсутній лог, `merge-tree` exit > 1 | диспетчер / інфраструктура | новий job на той самий SHA, ≤ 2 спроби; далі `MANUAL_INTERVENTION` + incident | повторюваний, обмежений 2 спробами (§11, ADR-002) |

Диспетчер **НЕ ПОВИНЕН** самостійно переписувати прикладний код (§23). Єдина корекція, яку він робить у git, — merge-коміти батчу та merge у `main`.

## 2. Матриця виявлення

Перевірки виконуються у два етапи: **SCAN** (дешево, read-only, без блокувань, без worktree) і **APPLY** (реальні merge у integration worktree під локом `repo+target_branch`, ADR-012).

| ID | Перевірка | Команда / техніка | Вартість | Дія при негативі |
|---|---|---|---|---|
| C0 | `main` не зрушив | `git rev-parse refs/heads/main` vs `batches.base_sha` | O(1) | батч застарів → §6 |
| C1 | вже інтегровано | `git merge-base --is-ancestor <head> main` (0 = так) | O(1) | `EXCLUDED(ALREADY_MERGED)`, закрити PR як merged |
| C2 | перетин файлів (сигнал) | `git diff --name-only $(git merge-base main <head>) <head>` для обох сторін, перетин множин | O(diff) | лише `signals += FILE_OVERLAP`; **не** виключення |
| C3 | текстовий конфлікт з main | `git merge-tree --write-tree --name-only main <head>` (git ≥ 2.38; на машині 2.45) | O(diff) | `MERGE_CONFLICT` + `conflicted_paths` |
| C4 | конфлікт із застосованими членами | той самий `merge-tree` проти tip integration branch | O(diff) | `BATCH_CONFLICT`, відкласти |
| C5 | семантична несумісність | інтеграційний прогін батчу (§30) | хвилини | `INTEGRATION_FAILURE` → §4 |

`git merge-tree --write-tree` не змінює worktree, index чи HEAD, тому SCAN безпечно виконувати з процесу `prd` паралельно з роботою агентів. `git merge --no-commit --no-ff` у integration worktree **СЛІД** використовувати лише в APPLY, під локом, з обов'язковим `git merge --abort` у `finally`.

**Чому «однакові файли» — сигнал, а не заборона (§25).** Три-сторонній merge працює на рівні hunk-ів: два PR, що змінюють різні ділянки одного файлу, зливаються чисто. Заборона за збігом шляхів серіалізувала б увесь репозиторій і порушила б §2 («конфліктні PR не блокують сумісні») та пряму норму §25. Тому критерій блокування — **результат фактичного merge** (C3/C4) і тести (C5), а збіг шляхів лише: (а) змушує виконати C3 навіть у дешевому циклі, (б) підвищує пріоритет інтеграційного прогону, (в) для критичних шляхів (`supabase/migrations/**`, `pr-dispatcher.toml`, `.github/**`, `scripts/**`, lock-файли) вимагає адресного блокування (`db-migrations`, `global-config`, `contracts`, ADR-012 п.6).

```text
FUNCTION scan(batch):                       # SCAN-фаза; виклик: seal(), кожен tick(), post-merge
  base ← batch.base_sha
  IF revParse("refs/heads/main") ≠ base: RETURN STALE_BASE       # C0 → §6
  FOR member IN batch.members ORDER BY queue_seq:
    head ← github.headSha(member.pr)        # джерело істини — GitHub, не БД (§16)
    IF head ≠ member.head_sha_at_seal: mark(member, HEAD_CHANGED); CONTINUE   # §6
    IF isAncestor(head, "main"): exclude(member, ALREADY_MERGED); CONTINUE     # C1
    IF NOT dependencySatisfied(member): exclude(member, DEPENDENCY_BLOCKED); CONTINUE
    paths ← changedPaths(mergeBase("main", head), head)
    FOR other IN batch.applied_members:              # уже застосовані в цьому батчі
      IF paths ∩ changedPaths(mergeBase("main", other.head), other.head) ≠ ∅:
        member.signals += FILE_OVERLAP(other.pr)                  # C2, §25
    IF touchesCriticalPath(paths): member.signals += NEEDS_ADDRESS_LOCK   # лок береться в APPLY (ADR-012 п.6)
    r ← mergeTree("main", head)                                       # C3, read-only
    IF r.exit = 1: exclude(member, MERGE_CONFLICT, r.conflictedPaths); CONTINUE
    IF r.exit > 1: exclude(member, CI_INFRASTRUCTURE_FAILURE); CONTINUE
    accept(member)
  RETURN verdicts
```

## 3. Правила порядку

1. Порядок у батчі: `priority DESC` (Emergency/High/Normal/Low, §18), далі `ready_at ASC` (FIFO), далі `queue_seq`. Пріоритет **МОЖЕ** переставити PR лише до `seal()` і лише якщо це не порушує `depends_on`.
2. Ранній сумісний PR **ПОВИНЕН** залишитися в батчі; конфліктний **ПОВИНЕН** бути відкладений (§23). Диспетчер **НЕ ПОВИНЕН** виключати ранній PR на користь пізнішого без явної причини (менший ризик, залежність, розмір).
3. Відкладений PR **НЕ ПОВИНЕН** отримувати задачу на виправлення, поки конфлікт існує лише з неінтегрованими змінами (§23, §29).
4. Після `MERGED` першої групи диспетчер **ПОВИНЕН** негайно переоцінити відкладені PR проти нового `main`: чисто → у наступний батч; конфлікт → `FIX_REQUIRED` власнику з новими `conflicting_files`.
5. `deferred_count` зберігається; після `max_deferrals` (типово 2, §18 «не допускати нескінченного очікування») PR переходить у `MANUAL_INTERVENTION` з incident, але **не** блокує чергу.
6. Порядок APPLY **ПОВИНЕН** бути детермінованим і відтворюваним: той самий `queue_seq`, той самий `base_sha`, жодних паралельних merge в один integration worktree (ADR-012 п.1).

## 4. Поділ батчу при повторюваному падінні (§31)

Конфігурація: `diagnostic_budget_runs` (типово 6), `diagnostic_budget_minutes` (типово 30), `infrastructure_retry_limit = 2` (§58). **Усі** діагностичні прогони — звичайні `test_jobs` з `priority = P1` і `required_slots = 1`, вони **ПОВИННІ** резервувати слоти з єдиного пулу 4 (§6) і **НЕ ПОВИННІ** мати окремого пулу.

1. Класифікувати помилку: інфраструктурна (падіння без тестового виводу, kill, timeout, відсутній лог) чи відтворювана (стабільне падіння на конкретному кроці).
2. Інфраструктурну — повторити той самий склад ≤ 2 разів; далі `MANUAL_INTERVENTION`.
3. Відтворювану — зафіксувати склад батчу (`seal()` уже виконано, склад не змінюється, §19).
4. Перевірити same-base: `revParse(main) = batch.base_sha`. Якщо ні — поділ **скасувати**, батч перезібрати на новій базі (§6, §22); діагностувати проти зміненого `main` заборонено.
5. Binary splitting за порядком APPLY: ділити навпіл, тестувати половини, рекурсія лише в невдалі.
6. Якщо обидві половини зелені, а повний склад — ні: це `BATCH_CONFLICT` між групами; обидві групи **МОЖУТЬ** інтегруватися окремо, переможець — за §3.
7. Якщо один PR зелений окремо, а пара — ні: обидва отримують `train-fix-required` з `related_prs` одне одного і спільним diagnostic URL. Не звинувачувати останній PR автоматично (§31).
8. Карантин проблемного PR; здорову частину **ПОВИНЕН** бути перевірено як **остаточний склад** перед merge (§31, §22), а не як «залишок» від попереднього прогону.
9. Бюджет вичерпано → `MANUAL_INTERVENTION`, incident, решта черги продовжує інтегруватися малими батчами (мінімум 1 PR).

```text
FUNCTION split(batch, failedRun):
  IF isInfra(failedRun) AND batch.infra_retries < 2: RETURN retrySameComposition(batch)
  ASSERT revParse("main") = batch.base_sha                       # same-base (§31 п.5)
  budget ← config.diagnostic_budget_runs
  healthy, bad ← [], []
  probe ← FUNCTION(group): IF budget ≤ 0: RETURN UNKNOWN; budget ← budget - 1
                            RETURN runIntegration(group, base = batch.base_sha, priority = P1, slots = 1)
  stack ← [batch.members.ordered]
  WHILE stack ≠ ∅:
    g ← stack.pop()
    IF |g| = 1: bad += g[0]; CONTINUE
    mid ← ceil(|g| / 2)
    FOR half IN [g[0..mid), g[mid..|g|)]:
      r ← probe(half)
      IF r = FAIL: stack.push(half)
      ELSE IF r = PASS: healthy += half
      ELSE: bad += half; MARK(UNKNOWN_ATTRIBUTION)                # без звинувачень
  IF budget ≤ 0 AND (stack ≠ ∅ OR bad ≠ ∅): MARK MANUAL_INTERVENTION; incident(...)
  IF bad = ∅ AND |healthy| > 1: MARK BATCH_CONFLICT(healthy)      # обидві половини зелені, повний склад — ні (§31 п.6–7)
  quarantine(bad); RETURN healthy                                 # далі — перевірка ОСТАТОЧНОГО складу (§31 п.8)
```

## 5. Протокол виправлення, що доставляється агенту (§29)

Подія `FIX_REQUIRED` (§28) містить рівно такі поля; відсутнє обов'язкове поле → подія невалідна, watcher її не доставляє.

| Поле | Значення |
|---|---|
| `event_id` | UUID v4; ключ ідемпотентності доставки (§17) |
| `event_type` | `FIX_REQUIRED` \| `MERGE_CONFLICT` \| `BATCH_CONFLICT` |
| `repository`, `pr_number`, `owner_agent_id`, `task_id`, `session_id` | з `pull_requests` / `tasks` |
| `head_sha`, `base_sha` | `head_sha` — версія, проти якої зроблено висновок; `base_sha` — `main`, з яким треба синхронізуватися |
| `batch_id` | `NULL` для `MERGE_CONFLICT` поза батчем |
| `reason_code` | один із шести кодів §1 |
| `conflicting_files` | масив шляхів (порожній лише для `POLICY_BLOCKED`) |
| `related_prs` | для `BATCH_CONFLICT` / спільного падіння |
| `diagnostic_url` | лог integration-прогону або `prd inspect-batch --json` |
| `required_action` | один канонічний текст дії ([AGENT-PROTOCOL.md](./AGENT-PROTOCOL.md) §4); покроковий перелік — нижче |
| `attempt_no`, `expires_at`, `forbidden_actions` | розширення для конфліктів: номер спроби (1–3), строк дії події, машинний список заборон |
| `created_at` | ISO-8601 UTC |

Обов'язкові кроки агента (§29): `git fetch origin` → `git checkout agent/<agent-id>/<task-id>` → `git merge origin/main` (або rebase, якщо політика проєкту це дозволяє) → розв'язати конфлікт **вручну**, зберігши функціональність обох сторін → локальні перевірки через Local Test Scheduler (§8) → `git push` у власну гілку → оновити **той самий** PR → дочекатися required checks → підтвердити прийняття задачі (ack). Кожен крок **ПОВИНЕН** бути видимим у `tasks.last_ack_at` та `fix_attempts`.

Заборони (порушення = `POLICY_BLOCKED` + incident): `git checkout --ours/--theirs` для всього набору файлів; `-X ours`/`-X theirs`; видалення чужої функціональності заради формального «чистого» merge; `git push --force` поза власною гілкою; `--force` без `--force-with-lease`; rebase опублікованої спільної гілки; merge у `main`; зміна лейблів, `pr-dispatcher.toml`, CI/deploy-конфігу, стану диспетчера, integration-гілки, чужих гілок і worktree; вимкнення або підміна перевірок; закриття PR.

Після 3 безрезультатних спроб (`agent_fix_attempt_limit = 3`) задача **ПОВИННА** бути ескалована оркестратору (§29) подією `ESCALATION` з повним пакетом: усі `attempt_no`, diff-и спроб, логи, `related_prs`. Диспетчер при цьому **НЕ ПОВИНЕН** блокувати здорові PR (§2, §29).

## 6. Застарілі результати

Результат перевірки валідний лише для точного `(head_sha, tree_sha, config_hash, deps_lock_hash, env_hash)` (ARCHITECTURE §5, інваріант 5). Тому: будь-яка зміна `head_sha` **ПОВИННА** анулювати readiness (§15) і всі пов'язані результати; `seal()` фіксує **незмінний** набір `(pr, head_sha)` і `base_sha` (§19, §22). Член, чий HEAD змінився під час тестування, позначається `SUPERSEDED` і **НЕ ПОВИНЕН** отримувати результати чужого прогону; активне тестування **НЕ ПОВИННО** скасовуватися через новий PR (§19) — результат просто не застосовується до нового HEAD. Перед фактичним merge диспетчер **ПОВИНЕН** повторно перевірити: `batch.base_sha = revParse(main)`, усі `head_sha` незмінні, `tree_sha` кандидата незмінний (§22). Якщо `main` зрушив — батч перезібрати на новій базі й перевірити заново (дозволено скоротити набір перевірок до тих, що зачеплені зміненими шляхами, за наявності path→check мапи).

## 7. Верифікація реальної інтеграції (§22)

Після merge у `main` диспетчер **ПОВИНЕН** виконати, в такому порядку:
1. `git -C C:\it\leonforge\repo fetch origin` і `git rev-parse origin/main` — зафіксувати `main_after` (та сама команда, що в [DEPLOYMENT.md](./DEPLOYMENT.md) §4 крок 1).
2. Для **кожного** члена: `git merge-base --is-ancestor <pr_head> main_after` → exit 0 обов'язковий. Це єдина підстава вважати PR інтегрованим.
3. Еквівалентність дерева: `git rev-parse <tested_candidate>^{tree}` = `git rev-parse main_after^{tree}` (для `--no-ff` merge кандидата на ту саму базу дерево мусить збігатися; додатково `git diff --quiet <tested_candidate> main_after`).
4. Якщо дерева різні: **НЕ** закривати PR, **НЕ** писати повідомлення про merge; стан батчу `MERGE_UNVERIFIED`, incident. Далі: якщо `main_after` містить кандидата і лише пізніші незалежні merge — перевірити, що їхні змінені шляхи не перетинаються з членами батчу, і підтвердити; інакше — перезібрати батч на `main_after` і повторити інтеграцію.
5. Закриття PR — лише після успішного кроку 2. Службовий PR `[PR TRAIN] Batch NNN` закривається з посиланням на `main_after`. Фіктивне «merged»-повідомлення заборонене (§22, §46).

## 8. Взаємодія з лейблами (§24)

| Стан / код | Статусний лейбл | Коли знімається |
|---|---|---|
| `READY` (усі перевірки на актуальному HEAD) | `train-ready` | при `enqueue()` → `train-queued` |
| `QUEUED` | `train-queued` | при `seal()` → `train-testing`; при виключенні → лейбл причини |
| `BATCHED` / `INTEGRATION_TESTING` | `train-testing` | при merge → зняти всі; при виключенні → лейбл причини |
| `CONFLICT` (`MERGE_CONFLICT`) | `train-conflict` | коли новий `head_sha` проходить C3 → `train-queued` |
| `FIX_REQUIRED` (`INTEGRATION_FAILURE`, парний `BATCH_CONFLICT`) | `train-fix-required` | після нового HEAD + зелених перевірок → `train-ready` |
| `WAITING_RETRY` / інфраструктура | `train-testing` (під час retry) | вичерпано retry → `train-blocked` |
| `BLOCKED` (`DEPENDENCY_BLOCKED`, `POLICY_BLOCKED`, manual hold) | `train-blocked` | після зняття умови → `train-ready` |
| `MERGED` | жодного статусного | усі статусні знімаються при merge |

Інваріант: **не більше одного** статусного лейбла одночасно; `train-priority` і `train-internal` — незалежні модифікатори, не статус. Порушення інваріанта виправляється `reconcile` за пріоритетом статусів (`train-conflict` > `train-fix-required` > `train-testing` > `train-blocked` > `train-queued` > `train-ready`), факт — в `incidents`. Користувацькі лейбли не видаляються (§24).

## 9. Розглянуті приклади

**(a) 10 READY PR, #4 конфліктує з main.** SCAN: #4 → C3 exit 1, `conflicting_files=[src/i18n/uk.ts]` → `train-conflict`, задача власнику; 9 інших → APPLY → P1 прогін → merge → §7 верифікація. `batches`: `B-001 MERGED, base_sha=X, candidate=C1`; `batch_members`: 9×`APPLIED`, #4 `EXCLUDED/MERGE_CONFLICT`; `pull_requests`: #4 `CONFLICT, reason_code=MERGE_CONFLICT, fix_attempts=1`.

**(b) Два PR конфліктують лише одне з одним.** #7 (`ready_at` раніший) і #9 обидва чисті проти `main`. APPLY: #7 застосовано; C4 для #9 → exit 1 → `BATCH_CONFLICT`, #9 `EXCLUDED`, `deferred_count=1`, лейбл лишається `train-queued`, задачі агенту немає. Після `MERGED` B-002 → переоцінка #9 проти нового `main`: чисто → у B-003. Якщо конфлікт лишився — `FIX_REQUIRED` з `related_prs=[7]`.

**(c) Два зелені окремо PR падають разом.** APPLY чистий; P1 прогін падає на `prd/build` → `INTEGRATION_FAILURE`; infra retry 1 раз → знову падіння; split: `#12` PASS, `#15` PASS, пара FAIL → `BATCH_CONFLICT(12,15)`, обом `train-fix-required`, `related_prs` взаємні, 3 діагностичні прогони з бюджету 6. `test_jobs`: 3 записи P1, `diagnostic_runs_used=3` на батчі; жоден слот не перевищено (≤ 4).

**(d) HEAD змінився під час інтеграційного тестування.** `#5` отримав push на 40-й секунді прогону. Прогін **не** скасовано; після завершення результат позначено `STALE` для нового HEAD; `batch_members[#5].status = SUPERSEDED`; батч із 8 членами проходить верифікацію й merge; новий HEAD #5 → наступний батч, readiness перераховано з нуля. `pr_transitions`: `INTEGRATION_TESTING→QUEUED, reason=HEAD_CHANGED`; `events`: `RESULT_DISCARDED`.

## 10. Метрики та приймання

Метрики (§54, лише з фактичних подій): `conflict_rate` = PR з ≥1 `MERGE_CONFLICT`/`BATCH_CONFLICT` / PR, що дійшли до `READY`; `time_to_resolution` p50/p95 = `FIX_REQUIRED` → наступний `READY`; `deferral_count` і частка PR з `deferred_count > 0`; `splits_per_incident` і `diagnostic_runs_per_batch`; `slot_cost_of_diagnostics`; `false_attribution_count` (карантин знято після ручного розбору); `stale_results_discarded`; `merge_verification_failures`.

| Пункт §60 | Що доводить | Тест-ID | Критерій проходження |
|---|---|---|---|
| 3 | конфліктний PR серед сумісних | `A60-03` (a: виключення; b: черга жива) | сумісні інтегровані тим самим батчем; конфліктний отримав рівно одну подію `FIX_REQUIRED`, черга не зупинилася |
| 4 | два PR конфліктують лише одне з одним | `A60-04` (a: порядок; b: переоцінка; c: ескалація) | ранній у батчі, пізній відкладений; після merge раннього — переоцінка; за стійкого конфлікту — задача власнику |
| 5 | два зелені PR із логічною несумісністю | `A60-05` | `BATCH_CONFLICT`, обидва отримали `related_prs`, жодного автоматичного звинувачення останнього |
| 6 | помилка інтеграційного CI | `A60-06` | `INTEGRATION_FAILURE` ≠ `CI_INFRASTRUCTURE_FAILURE`; retry ≤ 2; split; бюджет дотримано |
| 7 | зміна HEAD SHA під час тестування | `A60-07` | результат старого HEAD не застосовано; PR у наступному батчі |
| 8 | зміна main під час тестування | `A60-08` | батч перезібрано на новій базі; застарілий результат не використано |
| 16 | PR з обов'язковою залежністю | `A60-16` | `DEPENDENCY_BLOCKED`, лейбл `train-blocked`, автоматичне зняття після merge попередника |
| 20 | коректна інтеграція оригінальних PR | `A60-20` | `--is-ancestor` = 0 для кожного HEAD, дерево еквівалентне, жодного фіктивного merge-повідомлення |

Реєстр сценаріїв, фікстур і хвиль — [TEST-PLAN.md](./TEST-PLAN.md) §4 (ID `A60-*`, `A61-*`, `A62-*`, `A64-*`); ID вище **ПОВИННІ** збігатися з реєстром. Фікстури для цієї групи: bare-remote + реальний `git`, `Fake GitHub API`, fault injection у точках `CP1`–`CP6` з [RECOVERY.md](./RECOVERY.md) §10.
