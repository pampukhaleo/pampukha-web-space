# WORKTREE-LIFECYCLE — життєвий цикл робочих каталогів

Статус: **нормативний**. Версія 1.0. Дата: 2026-12-08. ПОВИНЕН / НЕ ПОВИНЕН / МОЖЕ — за RFC 2119.
Джерело: [MASTER-PLAN.md](./MASTER-PLAN.md) §25–27, §33–41, §47–48, §53, §55, §62. Рішення: ADR-007 (корінь), ADR-011 (гілки), ADR-012 (порядок блокувань), ADR-004 (SQLite) — [DECISIONS.md](./DECISIONS.md).
Межі: `C:\it\leonforge\repo` — головна робоча копія продукту, **некерована**; менеджер НЕ ПОВИНЕН її видаляти, переміщати чи змінювати її гілку (ADR-007). Керовані каталоги — лише під `C:\it\leonforge\worktrees`.
## 1. Модель

1.1. Worktree прив'язаний до **робочої сесії агента** (`agent_id`+`session_id`+`task_id`), а не до PR (§33).
1.2. Успішний merge НЕ ПОВИНЕН знищувати оточення активного чату: worktree переходить у `MERGED_IDLE` і зберігається (§27, §33).
1.3. Перевикористання МОЖЛИВЕ після merge: нова задача отримує **нову гілку від актуального `origin/main`**; продовження роботи у вже інтегрованій гілці й дописування в закритий PR заборонені (§33).
1.4. Один worktree = одна активна гілка = один task; паралельна незалежна задача агента ПОВИННА отримати окремий worktree (§25, §33).
1.5. Істина про реєстр — SQLite (ADR-004); `git worktree list --porcelain` — лише reconciliation (§50); менеджер працює без LLM, детермінованим кодом.
## 2. Реєстр: схема SQLite

**Авторитетні** (пише лише транзакція `prd`): `id, repo_id, abs_path, agent_id, session_id, task_id, branch, base_sha, pr_number, state, pinned, created_at, last_activity_at, last_merge_at, lock_*`. **Похідні** (істина — git, ОС, `test_jobs`): `head_sha, dirty, untracked_count, ignored_fingerprint, unpushed_commits, active_jobs_json, active_procs_json, size_bytes, ttl_deadline_at, cleanup_eligible, cleanup_reason`.

```sql
CREATE TABLE worktrees (
  id TEXT PRIMARY KEY,                            -- wt-<agent>-<task>-<short-ts>
  repo_id TEXT NOT NULL REFERENCES repositories(id),
  abs_path TEXT NOT NULL,                         -- C:\it\leonforge\worktrees\wt-…
  agent_id TEXT NOT NULL, session_id TEXT,        -- session_id NULL після закриття сесії
  task_id TEXT, branch TEXT NOT NULL,             -- ADR-011: agent/<agent>/<task>
  base_sha TEXT NOT NULL,                         -- origin/main на момент створення
  head_sha TEXT, pr_number INTEGER,               -- head_sha ПОХІДНЕ (істина — git)
  state TEXT NOT NULL,                            -- 12 станів §35
  pinned INTEGER NOT NULL DEFAULT 0,
  cleanup_eligible INTEGER NOT NULL DEFAULT 0,    -- ПОХІДНЕ від предиката §7
  cleanup_reason TEXT,                            -- reason code, напр. UNTRACKED_VALUABLE
  created_at TEXT NOT NULL, last_merge_at TEXT,   -- ISO-8601 UTC
  last_activity_at TEXT NOT NULL,                 -- лише значуща активність (§6)
  ttl_deadline_at TEXT NOT NULL,                  -- ПОХІДНЕ: last_activity_at + 24h
  dirty INTEGER NOT NULL DEFAULT 0, untracked_count INTEGER,   -- ПОХІДНІ
  ignored_fingerprint TEXT, unpushed_commits INTEGER,          -- ПОХІДНІ
  active_jobs_json TEXT, active_procs_json TEXT,  -- ПОХІДНІ: test_jobs, Job Objects
  size_bytes INTEGER, size_measured_at TEXT,      -- ПОХІДНЕ: DISK-MANAGEMENT §7
  lock_owner TEXT, lock_token TEXT, lock_acquired_at TEXT,
  version INTEGER NOT NULL DEFAULT 1, updated_at TEXT NOT NULL
);
CREATE UNIQUE INDEX ux_wt_path ON worktrees(abs_path COLLATE NOCASE);  -- NTFS нечутливий до регістру
CREATE UNIQUE INDEX ux_wt_branch ON worktrees(branch) WHERE state <> 'REMOVED';
CREATE INDEX ix_wt_ttl ON worktrees(state, ttl_deadline_at) WHERE pinned = 0;
CREATE INDEX ix_wt_agent ON worktrees(agent_id, state);
CREATE INDEX ix_wt_elig ON worktrees(cleanup_eligible, state);
CREATE INDEX ix_wt_pr ON worktrees(pr_number);
-- журнали: worktree_transitions(id, worktree_id, from_state, to_state, reason_code, actor, head_sha, at)
--           worktree_cleanup_audit(id, worktree_id, at, decision, reason_codes, bytes_freed, dry_run, cmds_json)
```
## 3. Каталог і найменування (уточнення ADR-007)

3.1. Корінь `C:\it\leonforge\worktrees\`; плаский layout `<wt-id>` = `wt-<agent>-<task>-<short-ts>` (`wt-a3-T142-8f2k`; `short-ts` — base36 від `unix/60`, монотонний у межах процесу). Це остаточна форма ADR-007: вкладеність `<agent>/<task>` відкинута, бо з'їдає бюджет довжини шляху й не дає унікальності при повторному використанні task-id.
3.2. Валідація: `^wt-[a-z0-9]{1,12}-[a-z0-9]{1,16}-[0-9a-z]{4}$`; agent/task-id транслітеруються в lower-kebab; заборонені `<>:"/\|?*`, пробіли, крапка в кінці, зарезервовані `CON PRN AUX NUL COM1-9 LPT1-9`; non-ASCII НЕ ДОПУСКАЄТЬСЯ (оригінальний заголовок задачі живе в `tasks.title`, не в імені каталогу).
3.4. MAX_PATH: корінь — 28 символів, wt-id ≤ 40 ⇒ база ≤ 68; глибокі артефакти (`node_modules\.vite\deps\…`, `test-results\…\attachments\…`) виходять за 260. Пом'якшення обов'язкові разом: (а) `git config core.longpaths true` + перевірка `HKLM\SYSTEM\CurrentControlSet\Control\FileSystem\LongPathsEnabled=1` у preflight; (б) власний walker з префіксом `\\?\`; (в) відмова створювати шлях, довший за 240 (`PATH_TOO_LONG`); (г) жодної вкладеності `worktrees\a\b\c`; (д) символічні посилання не використовуються (немає привілеїв), junction для `node_modules` НЕ ДОПУСКАЄТЬСЯ (4.7).
## 4. Потік створення

1. Валідувати запит: `repo`, `base_branch=main`, `agent_id`, `task_id`, `task_title`; `ALREADY_EXISTS`, якщо агент уже володіє активним worktree для цього task.
2. `git -C C:\it\leonforge\repo fetch --prune origin`; зафіксувати `base_sha = origin/main`.
3. Блокування в порядку ADR-012: спершу `repo+target_branch`, потім `worktree:<wt-id>`; таймаут 30 с ⇒ `LOCK_TIMEOUT`.
4. Унікальність: `git rev-parse --verify --quiet refs/heads/<branch>` і `git ls-remote --heads origin <branch>` порожні, `ux_wt_branch` не порушено, каталог не існує, `git worktree list --porcelain` його не містить, `ux_wt_path` не порушено.
5. `git -C <repo> worktree add -b <branch> <path> <base_sha>` — єдина дозволена форма (не `cp -r`, не `git clone`).
6. Provisioning залежностей за D-1 (4.7); провал ⇒ каталог прибирається (`worktree remove --force` дозволений лише для щойно створеного й ще не зареєстрованого), реєстр не пишеться.
7. Записати рядок (`state=ACTIVE`, `last_activity_at=now`, `ttl_deadline_at=now+24h`), transition `NULL→ACTIVE`, commit.
8. Емітувати `worktree.created` у `events` (§28); ack викликачу — лише після commit (ідемпотентний ключ `wt-id`).
9. НЕ ПОВИНЕН чіпати `C:\it\leonforge\repo`, його `dist/` чи `node_modules`.

4.7. **Рішення D-1 — залежності per-worktree, спільний лише кеш пакетів.** Кожен worktree має власний `node_modules` через `npm ci --prefer-offline --no-audit --fund=false` зі спільним `%LOCALAPPDATA%\npm-cache`. Відкинуто: hoisting у спільний каталог (ламає ізоляцію §25 — різні гілки вимагають різних версій, Vite/esbuild резолвлять фізично); junction на спільний `node_modules` (один змінюваний каталог для кількох агентів — заборона §41, плюс postinstall puppeteer пише всередину); pnpm-store з hardlink-ами (≈10× економія, але зміна lockfile — PROD-4 — і ризик phantom-dependency у Vite; РЕКОМЕНДОВАНО як W2-експеримент, не як v1).
4.8. Ціна D-1: `npm ci` ≈ 480–560 MB на worktree; бюджет ≤ 6 одночасних worktree ⇒ ≈ 3.4 GB проти 38.9 GB вільного (2026-12-08), пороги — DISK-MANAGEMENT §2.
## 5. Стани та переходи (§35)

| Стан | Тригер | Наступний стан | Блокує видалення |
|---|---|---|---|
| `ACTIVE` | створено, агент підключився | `DEVELOPING` | так |
| `DEVELOPING` | тестова задача прийнята планувальником | `TESTING` | так |
| `TESTING` | усі jobs завершено | `WAITING_FOR_MERGE` (успіх) / `DEVELOPING` (падіння) | так |
| `WAITING_FOR_MERGE` | диспетчер: конфлікт або падіння | `FIX_REQUIRED` | так |
| `WAITING_FOR_MERGE` | підтверджено `MERGED` (`merge-base --is-ancestor`) | `MERGED_IDLE` | ні |
| `FIX_REQUIRED` | агент запушив виправлення | `DEVELOPING` | так |
| `MERGED_IDLE` | нова задача в тому ж чаті | `REUSABLE` → `ACTIVE` (нова гілка) | ні |
| `MERGED_IDLE`/`REUSABLE` | TTL вичерпано і предикат §7 = true | `CLEANUP_PENDING` | ні (готується) |
| `CLEANUP_PENDING` | новий запит або re-check не пройдено | `ACTIVE`/`REUSABLE` (скасування) | так |
| `CLEANUP_PENDING` | `git worktree remove` успішний | `REMOVED` | термінальний |
| придатний стан | предикат §7 = false | `CLEANUP_BLOCKED` | так |
| `CLEANUP_BLOCKED` | причину усунено | `MERGED_IDLE`/`REUSABLE` | ні |
| `ACTIVE`/`REUSABLE` | каталог відсутній або пошкоджений | `RECOVERY_REQUIRED` | так |
| `RECOVERY_REQUIRED` | відновлено (§9) | `ACTIVE`/`REUSABLE` | так до завершення |
| будь-який | `worktree-pin` | `PINNED` | так |
| `PINNED` | `worktree-unpin` | попередній стан з журналу | ні |

5.1. `PINNED` — похідне відображення прапорця `pinned`; поки `pinned=1`, перехід у `CLEANUP_PENDING` заборонений незалежно від TTL.
5.2. Блокують видалення: `ACTIVE, DEVELOPING, TESTING, WAITING_FOR_MERGE, FIX_REQUIRED, PINNED, RECOVERY_REQUIRED` (§35); `MERGED_IDLE`/`REUSABLE` — лише за предикатом; `CLEANUP_BLOCKED` не придатний, доки причина не знята.
5.3. Кожен перехід ПОВИНЕН мати рядок у `worktree_transitions` (`reason_code`, `head_sha`, `at`, `actor`); перехід без журналу заборонений інваріантом `store.tx()`.
## 6. TTL і політика зберігання (§36)

| Параметр | Значення | Конфіг |
|---|---|---|
| TTL неактивності | 24 год | `worktree_idle_ttl_hours = 24` |
| Сканування очищення | кожні 15 хв | `worktree_cleanup_interval_minutes = 15` |
| Попередження про брудний worktree | 72 год | `dirty_worktree_warning_hours = 72` |
| Явне завершення сесії | негайно, якщо безпечно | подія `session.ended` |
| Integration worktree | після завершення батчу | `integrator` |
| Очищення на старті | увімкнене | `worktree_cleanup_on_startup = true` |
| Force-видалення | вимкнене | `worktree_force_delete = false` |

6.1. **Значуща активність** (оновлює `last_activity_at`): виконаний запит користувача в сесії цього worktree; зміна tracked-файлів (`git status` delta або mtime tracked-файлу новіший за `last_activity_at`); commit/push/`worktree-restore` з цього каталогу; старт і завершення test job у ньому; `worktree-pin`, `worktree-inspect --touch` (лише власник).
6.2. **НЕ продовжують TTL**: відкритий GUI-чат без запитів; heartbeat сервісу й агента; polling і reconciliation (60 с); події Watcher-а; `git status`, `worktree-list`, `worktree-inspect` без `--touch`; TTL-сканування; вимірювання розміру; будь-яке читання каталогу менеджером (§36). TTL відраховується від `last_activity_at` після завершення всіх пов'язаних задач; поки є активні `test_jobs`, TTL не застосовується (`TESTING` блокує); брудний worktree довше 72 год ⇒ попередження власнику + `CLEANUP_BLOCKED`, без автовидалення.
## 7. Предикат безпечного видалення (§37) — виконуваний чек-лист

Виконується транзакційно під ексклюзивним блокуванням worktree і **повторно після** його отримання (§8); кожен непройдений пункт додає reason code, перший — `cleanup_reason`. Коди тут канонічні; OPERATIONS.md показує короткі alias-и для діагностики: `DIRTY_TRACKED`→`DIRTY`, `UNTRACKED_VALUABLE`→`UNTRACKED`, `UNPUSHED_UNIQUE`→`UNPUSHED_COMMITS`, `JOB_ACTIVE`→`ACTIVE_JOB`, `PR_OPEN`→`OPEN_PR`.
1. `state ∈ {MERGED_IDLE, REUSABLE, CLEANUP_PENDING}` — інакше `STATE_PROTECTED`.
2. Немає активної розробки: у `sessions` немає `turn_state='RUNNING'` для `session_id` — інакше `DEV_ACTIVE`.
3. Немає активних запитів: `requests WHERE session_id=? AND state IN ('PENDING','RUNNING')` = 0 — інакше `REQUEST_ACTIVE`.
4. Немає тестів і складань: `test_jobs WHERE worktree_id=? AND state IN ('QUEUED','LEASED','RUNNING')` = 0; фізично — немає живого Job Object з цим `worktree_path` (ADR-005) і немає процесу з `ExecutablePath` під `<path>\` (`Get-CimInstance Win32_Process -Filter "ExecutablePath LIKE 'C:\\it\\leonforge\\worktrees\\wt-…%'"`) — інакше `JOB_ACTIVE`.
5. Немає незавершеної git-операції: у gitdir `<repo>\.git\worktrees\<wt>` відсутні `MERGE_HEAD`, `CHERRY_PICK_HEAD`, `REVERT_HEAD`, `BISECT_LOG`, `rebase-merge\`, `rebase-apply\`, `sequencer\` (`git -C <wt> rev-parse --git-path MERGE_HEAD` тощо) — інакше `GIT_OP_IN_PROGRESS`.
6. Немає відкритого PR, що потребує роботи: `pr_number IS NULL` або стан PR ∈ {`MERGED`,`CLOSED`} — інакше `PR_OPEN` (§62.6, §62.7).
7. Немає незакомічених змін: `git -C <wt> status --porcelain=v2 --untracked-files=no -z` порожній — інакше `DIRTY_TRACKED`.
8. Немає цінних untracked: усі записи `git status --porcelain=v2 -z --untracked-files=all` ПОВИННІ відповідати allowlist DISK-MANAGEMENT §3 — інакше `UNTRACKED_VALUABLE` (§62.10).
9. Немає цінних ignored: `git status --porcelain=v2 --ignored=matching -z`, відфільтрувати регенеровувані (`node_modules/`, `dist/`, `.vite/`, `test-results/`, `playwright-report/`, `coverage/`, `logs/*.log`); залишок непорожній ⇒ `IGNORED_VALUABLE`. **`.gitignore` НЕ є дозволом на видалення** (§37, §62.11).
10. Немає stash: `git -C <wt> stash list` — будь-який запис блокує (`STASH_PRESENT`); власні stash-и менеджера ПОВИННІ мати префікс `[<wt-id>]`, бо `refs/stash` спільний для всіх worktree одного репо.
11. Немає унікальних неопублікованих комітів: `git -C <wt> rev-list --count HEAD --not --remotes` = 0 **і** `HEAD` досяжний з `origin/main` або віддаленої гілки — інакше `UNPUSHED_UNIQUE` (§62.12).
12. Не закріплений: `pinned = 0` — інакше `PINNED` (§62.13).
13. TTL вичерпано: `now_utc >= ttl_deadline_at` АБО отримано `session.ended` — інакше `TTL_NOT_ELAPSED` (§62.5).
14. Контекст задачі збережено: `tasks.context_snapshot_path` існує, sha256 збігається, snapshot містить task/branch/base_sha/head_sha/змінені файли/останні логи — інакше `CONTEXT_MISSING`.
15. Оточення відновлюване: `git ls-remote origin <branch>` не падає, lockfile у snapshot, кеш пакетів присутній — інакше `ENV_NOT_RESTORABLE`.
16. Немає конкуруючого cleanup/restore того ж `id` (`cleanup_token` вільний) — інакше `RACE`.

7.1. Усі 16 пройдено ⇒ `cleanup_eligible=1`, стан `CLEANUP_PENDING`, далі **лише** `git -C <repo> worktree remove <path>`. `--force` НЕ є стандартним механізмом (`worktree_force_delete = false`): дозволений виключно `worktree-cleanup --force --reason=<text>` з підтвердженням власника і записом у `worktree_cleanup_audit`. Після видалення: перевірити зникнення каталогу, `git worktree prune`, `state=REMOVED`, `bytes_freed`, подія `worktree.removed`. **Невизначеність ⇒ `CLEANUP_BLOCKED`** (§37).
## 8. Захист від гонок (§38)

8.1. Блокування: рядок у `locks` з ключем `worktree:<id>`, власником, lease 120 с (heartbeat 30 с) і монотонним `fencing_token`; фізично — O_EXCL-файл `C:\it\leonforge\infra\state\locks\wt-<id>.lock` (`CreateNew`), щоб захист діяв навіть за двох інстансів.
8.2. Порядок ADR-012 незмінний: `repo+branch → batch → worktree → slots → deployment`; менеджер бере `worktree` після `repo+branch` (потрібен при видаленні гілок) і ніколи не бере `slots`.
8.3. Двофазність: (1) commit `CLEANUP_PENDING` + `cleanup_token` (tombstone видно всім), (2) re-check предиката під блокуванням, (3) фізичне видалення, (4) `REMOVED`.
8.4. Scheduler ПОВИНЕН у транзакції резервування слота перевірити `state NOT IN ('CLEANUP_PENDING','REMOVED') AND cleanup_token IS NULL`, інакше `WORKTREE_DISAPPEARING`; старт job у каталозі, що видаляється, заборонений (§38).
8.5. Новий запит під час `CLEANUP_PENDING` до фізичного видалення ⇒ очищення скасовується (`ACTIVE`/`REUSABLE`, подія `cleanup.cancelled`); після `REMOVED` ⇒ потік §9. Після видалення — reconciliation з `git worktree list --porcelain`; розбіжність ⇒ інцидент + `RECOVERY_REQUIRED`, не «тихе» виправлення.
## 9. Відновлення старого чату (§39)

1. Виявити, що `abs_path` відсутній або не є worktree (`git -C <path> rev-parse` падає), а сесія й чат існують; взяти `recovery:<session_id>` (той самий `worktree:<id>`, якщо збережений) у порядку ADR-012, таймаут 60 с.
2. `git -C <repo> fetch --prune origin`; зафіксувати актуальний `origin/main`.
3. `git -C <repo> worktree add -b <new-branch> <path> origin/main`; вільний `wt-id` перевикористати, інакше новий `wt-id` з новим `short-ts`.
4. Відновити контекст з `tasks` + `context_snapshot`, прикріпити до нової сесії й повідомити агента, що каталог перестворено.
5. Створити **нову** гілку для нової задачі; НЕ продовжувати на вже інтегрованій гілці й НЕ відновлювати закритий PR (§33, §39).
6. Відновити залежності за D-1, перевірити чистий `git status`, оновити `state=ACTIVE`/`base_sha`/`head_sha`, подія `worktree.restored`; віддати каталог без ручних дій користувача (§39).
## 10. Очищення гілок (§40)

10.1. Локальна `agent/*` МОЖЕ бути видалена лише коли: PR `MERGED` і `git merge-base --is-ancestor <head> origin/main`; `rev-list --count <branch> --not --remotes` = 0; жоден worktree не тримає гілку; жоден відкритий PR не має її head-ом; немає активних jobs; діагностика заархівована. Форма — `git branch -d`; `-D` заборонено поза `--force` з аудитом.
10.2. НІКОЛИ: гілка незавершеної задачі, гілка з унікальними комітами, `main`, `integration/*` під час активного батчу, гілка, потрібна іншому PR (§40).
10.3. Віддалені гілки — за політикою репозиторію; за замовчуванням зберігаються після merge, автоматичне видалення не виконується (лише явна команда власника); `integration/train-*` видаляється після завершення батчу і збереження діагностики. `git worktree prune` прибирає лише застарілі адміністративні записи (каталог уже зник), НЕ замінює безпечне видалення (§40) і ніколи не застосовується до наявного каталогу.
## 11. Операції (§55)

| Команда | Семантика | Приклад |
|---|---|---|
| `worktree-list` | активні/неактивні/закріплені, розмір, TTL, стан, причина блокування (§53) | `prd worktree-list --state CLEANUP_BLOCKED --json` |
| `worktree-inspect` | реєстр + git-факти + предикат §7 по пунктах | `prd worktree-inspect wt-a3-T142-8f2k` |
| `worktree-pin` / `worktree-unpin` | закріплення (забороняє автоочищення) / зняття | `prd worktree-pin wt-a3-T142-8f2k --reason "demo"` |
| `worktree-cleanup` | прогнати предикат; типово `--dry-run`, видалення лише з `--apply` | `prd worktree-cleanup --apply --id wt-a3-T142-8f2k` |
| `worktree-restore` | потік §9, ідемпотентний | `prd worktree-restore --session <sid>` |

11.1. `worktree-cleanup` без `--id` обробляє всі придатні; кожна відмова дає `CLEANUP_BLOCKED` + reason code у виводі й аудиті, без «тихих» пропусків. Жодна команда не обходить предикат §7; `--force` потребує підтвердження власника і пише `worktree_cleanup_audit` (§55).
## 12. Приймання (§62) і керований час

| # | Сценарій §62 | Тест | Ключова перевірка |
|---|---|---|---|
| 1 | Створення worktree | `A62-01` | каталог+гілка+рядок реєстру, `git worktree list` містить його |
| 2 | Паралельна робота агентів | `A62-02` | 3 агенти, 3 різні каталоги й гілки, без перетину файлів |
| 3 | Merge за активного чату | `A62-03` | після MERGED стан `MERGED_IDLE`, каталог на місці |
| 4 | Перевикористання | `A62-04` | нова гілка від нового `origin/main`, той самий каталог |
| 5 | Очищення після 24 год | `A62-05` | `now=t+25h` ⇒ `CLEANUP_PENDING` → `REMOVED` |
| 6 | Захист з відкритим PR | `A62-06` | `PR_OPEN` ⇒ `CLEANUP_BLOCKED`, каталог цілий |
| 7 | Захист з конфліктним PR | `A62-07` | `FIX_REQUIRED` + конфлікт ⇒ `STATE_PROTECTED` |
| 8 | Захист з активними тестами | `A62-08` | `JOB_ACTIVE`, слот не звільнено, каталог цілий |
| 9 | Захист незакомічених змін | `A62-09` | `DIRTY_TRACKED`, файл на місці після спроби |
| 10 | Захист untracked | `A62-10` | `notes.md` поза allowlist ⇒ `UNTRACKED_VALUABLE` |
| 11 | Захист цінних ignored | `A62-11` | `.env.local`, `user-data/` ⇒ `IGNORED_VALUABLE` |
| 12 | Захист унікальних комітів | `A62-12` | локальний коміт без push ⇒ `UNPUSHED_UNIQUE` |
| 13 | Захист закріпленого | `A62-13` | `pinned=1` + TTL вичерпано ⇒ `PINNED` |
| 14 | Одночасний тест і очищення | `A62-14` | один перемагає, інший отримує `WORKTREE_DISAPPEARING`/`RACE` |
| 15 | Повернення в старий чат | `A62-15` | запит під час `CLEANUP_PENDING` ⇒ скасування |
| 16 | Відновлення після видалення | `A62-16` | `worktree-restore` повертає каталог, нову гілку, залежності |
| 17 | Integration worktree | `A62-17` | після батчу `REMOVED`, `integration/train-*` прибрана |
| 18 | Нестача диска | `A62-18` | тригер = DISK-MANAGEMENT §10 (`DSK-18`); видалення лише за §7 |
| 19 | Перезапуск менеджера | `A62-19` | стан і TTL відновлені, без подвійного очищення |
| 20 | Некеровані каталоги | `A62-20` | `C:\it\leonforge\repo` і `C:\it\leonforge\manual\*` не видаляються |

12.1. **Керований час** (§62): очікування 24 год заборонене. `Clock` — інтерфейс із `SystemClock` і `FakeClock`; у тестах `clock.mode=test`, `PRD_FAKE_NOW=<iso>` або фікстура ставить `last_activity_at = now − 25h`; скан — `prd worktree-cleanup --apply --now 2026-12-09T12:00:00Z`. `A62-05` проходить за секунди, та сама механіка — для 72-годинного попередження (`A62-05b`).
12.2. ID тестів синхронізовані з TEST-PLAN.md (`A62-NN` — канонічні, `WT-NN` — alias модульного набору); кожен тест ПОВИНЕН перевіряти реєстр, фізичний диск і `git worktree list` — інакше «зелений» тест нічого не доводить (§74).
