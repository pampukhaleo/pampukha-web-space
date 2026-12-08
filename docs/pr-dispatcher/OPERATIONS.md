# OPERATIONS — експлуатація, моніторинг і керування

Статус: **нормативний**. Версія 1.0. Дата: 2026-12-08. Джерело вимог: [MASTER-PLAN.md](./MASTER-PLAN.md) §51–55, §59, §73.
Рішення: [DECISIONS.md](./DECISIONS.md) — ADR-004 (SQLite WAL), ADR-006 (PAT→App), ADR-009 (shadow), ADR-012 (порядок блокувань), ADR-014 (Task Scheduler). Пов'язані: [SECURITY.md](./SECURITY.md), [ARCHITECTURE.md](./ARCHITECTURE.md), `RECOVERY.md`, `DEPLOYMENT.md`, `DISK-MANAGEMENT.md`, `WORKTREE-LIFECYCLE.md`, `AGENTS.md`.
Позначення: `prd` = `C:\it\leonforge\infra\pr-dispatcher\bin\prd.cmd` (обгортка над `node dist\main.js`); URL `http://127.0.0.1:4780`; **⛔** = необоротна/руйнівна команда.

## 1. Щоденна модель роботи

**Відбувається саме:** опитування GitHub кожні 60 с + `reconcile` (§17); переходи станів PR (§16); формування батчу (вікно 60–300 с, ≤ 10 PR); перевірки в межах 4 слотів; merge у `main` після зелених інтеграційних перевірок; реліз + послідовний deploy (по одному на environment); очищення worktree раз на 15 хв (TTL 24 год); поновлення агентів через `dsh headless` (ADR-010); метрики з `events` (§54).
**Потребує власника:** перший автономний merge (вихід із shadow, ADR-009: ≥ 20 батчів, 0 розбіжностей, 5 зелених прогонів); ротація секретів; зміна required checks/правил; необоротні міграції Supabase; `rollback-release`; аварійний bypass `main`; будь-який ⛔ з `--confirm`.
**Сигнали здоров'я:** `GET /healthz` → `{"ok":true}`; heartbeat кожні 15 с; `prd status` → `uptime`, `last_reconcile_at` (норма < 90 с), `slots.used` 0–4, `queue.depth`, `github.rate_limit.remaining`. **Куди дивитися першим:** (1) `prd status` → (2) `state\logs\prd-<date>.log` → (3) `events` за `correlation_id` → (4) `prd inspect-pr/-batch` → (5) GitHub (фактичний стан PR/SHA). Спершу встановити, **що** зламалося (диспетчер, GitHub, ресурси, агент), і лише потім втручатися.

## 2. Життєвий цикл сервісу

```powershell
Get-ScheduledTask -TaskName 'Leonforge PR Dispatcher' | Select State     # стан
Get-Process -Id (Get-Content 'C:\it\leonforge\infra\state\prd.pid') -ErrorAction SilentlyContinue
Start-ScheduledTask -TaskName 'Leonforge PR Dispatcher'                 # старт (ADR-014)
Stop-ScheduledTask  -TaskName 'Leonforge PR Dispatcher'; Start-Sleep 5  # стоп
Get-Process -Name node | Where-Object { $_.Path -like '*pr-dispatcher*' } # переконатися, що впав
Start-ScheduledTask -TaskName 'Leonforge PR Dispatcher'                  # рестарт
cd C:\it\leonforge\infra\pr-dispatcher; node dist\main.js --service --log-level debug  # діагностика
```
Реєстрація задачі (один раз, W1):
```powershell
$a  = New-ScheduledTaskAction -Execute 'node.exe' -Argument 'dist\main.js --service' `
        -WorkingDirectory 'C:\it\leonforge\infra\pr-dispatcher'
$t1 = New-ScheduledTaskTrigger -AtLogOn;   $t1.Delay = 'PT30S'
$t2 = New-ScheduledTaskTrigger -AtStartup; $t2.Delay = 'PT30S'
$p  = New-ScheduledTaskPrincipal -UserId $env:USERNAME -LogonType S4U -RunLevel Limited
$s  = New-ScheduledTaskSettingsSet -RestartCount 3 -RestartInterval (New-TimeSpan -Minutes 1) `
        -StartWhenAvailable -ExecutionTimeLimit ([TimeSpan]::Zero) -MultipleInstances IgnoreNew -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries
Register-ScheduledTask -TaskName 'Leonforge PR Dispatcher' -Action $a -Trigger $t1,$t2 -Principal $p -Settings $s
```
- Тригери: **AtLogOn + 30 с** (основний: повний доступ до профілю й DPAPI) і **AtStartup + 30 с** (резервний; діє лише для задачі, що запускається без входу користувача). Відоме обмеження: S4U-задача не має мережевих облікових даних і не завжди має завантажений профіль для DPAPI — перевірити в W1; якщо `prd status` не бачить GitHub-токена, лишити тільки AtLogOn (ADR-014 не вимагає старту без входу).
- `-RestartCount 3 / PT1M` = рестарт на падінні; `ExecutionTimeLimit = 0` = без обмеження; `MultipleInstances IgnoreNew` = другий екземпляр не запускається (+ файловий lock `state\prd.lock`).
- **Логи**: `infra\state\logs\prd-YYYYMMDD.log` (щодня + 10 MiB, 30 діб), job-логи `state\logs\jobs\<job-id>.log` (14 діб), `state\audit\anchor-*.json` (SECURITY §9); чистка о 03:00 самим сервісом.
- **Порт зайнятий**: `Get-NetTCPConnection -LocalPort 4780 -State Listen | Select -Expand OwningProcess` → `Get-CimInstance Win32_Process -Filter "ProcessId=<pid>" | Select CommandLine`. Свій старий `prd` → `Stop-Process -Id <pid>` (звільнить Job Objects) і старт; чужий процес → **не вбивати** (SECURITY §8: надійна ідентифікація), змінити `http_port` у `global.toml` і перезапустити.
- Після рестарту — обов'язковий §50-recovery (процеси, слоти, SHA, батчі, worktree, незавершений deploy); до `recovery.completed=true` команди запису відхиляються (`E_RECOVERING`).

## 3. Моніторинг (§51–53)

`prd status` (дашборд `http://127.0.0.1:4780/ui`, токен із `state\api-token`) показує:

| Блок | Поля |
|---|---|
| Диспетчер | `state` (`running/paused/recovering/shadow`), `uptime`, `version`, `last_reconcile_at`, `github.rate_limit.{remaining,reset}` |
| Батч | `batch_id`, `state` (`COLLECTING/SEALED/TESTING/MERGING/DONE`), `members[]`, `age_sec`, `window_sec` |
| PR | `READY`/`QUEUED`/`TESTING`/`CONFLICT`/`FIX_REQUIRED` — номери, агент, `wait_sec`, `head_sha@{8}`, причина очікування |
| CI / реліз | останні `prd/*` на `main` і на HEAD батчу; `last_merge`, `last_deploy`, `production.version` (= вміст `gh-pages`), `deploy_queue.depth` |
| Помилки | останні 20 інцидентів: `reason_code`, `target`, `count`, `first_seen` |

**4 слоти** (`prd test-status`) — для зайнятого: проєкт, агент, PR, тип перевірки, команда (маскована), час запуску, тривалість, пріоритет (P0–P4), посилання на лог (`state\logs\jobs\<job-id>.log`); для вільного — `FREE` + `since`. `prd test-queue` додає **причину** очікування (`NO_FREE_SLOTS`, `NEEDS_N_SLOTS`, `BLOCKED_BY_DEPLOY_LOCK`, `DISK_CRITICAL`, `PAUSED`, `DEDUPED`, `WAITING_TIMEOUT_FREE`) і `aging_score`. Машина: CPU (`Get-Counter`), RAM, диск (`Get-PSDrive C`) — §8.
**Worktree** (`prd worktree-list`): `id`, агент, гілка, PR, `state` (§35), `size_mb`, `last_activity`, `ttl_left`, `pinned`, `blocking_reason` (`DIRTY`, `UNTRACKED`, `IGNORED_VALUABLE`, `UNPUSHED_COMMITS`, `ACTIVE_JOB`, `OPEN_PR`, `PINNED`, `GIT_OP_IN_PROGRESS`); сортування `--sort size|age` — перший крок діагностики диска.

## 4. Керуючі команди (§55)

27 команд CLI = 25 із §55 + `test-submit` і `test-logs` (вимоги §8 «єдина точка запуску» / «перегляд логів»; уже вживані в `AGENTS.md`). CLI приймає дефісну й пробільну форми (`test-submit` = `test submit`). Усі, крім `status`, пишуть `events` (SECURITY §9) з `actor`/`result`.

| № | Команда | Семантика | Обов'язкові аргументи | Гарантії | ⛔ |
|---|---|---|---|---|---|
| 1 | `status` | агрегат стану системи | — | read-only; `--audit` показує bypass-події | — |
| 2 | `pause` | заборонити запуск нових операцій | `--reason` | не перериває поточні необоротні; слоти/деплой-лок не утримуються під час pause (ADR-012) | — |
| 3 | `resume` | зняти pause | `[--force]` | лише після `recovery.completed`; `--force` — вихід із safe-mode, журналюється (RECOVERY) | — |
| 4 | `queue` | черга інтеграції | — | read-only | — |
| 5 | `hold-pr` | ручне блокування PR → `BLOCKED` | `--pr`, `--reason` | не обходить required checks; не скасовує активний батч | — |
| 6 | `release-pr` | зняти hold | `--pr` | не повертає в `READY`, якщо checks застарілі (§15) | — |
| 7 | `retry-pr` | повторні перевірки PR | `--pr`, `[--check ctx]` | лише актуальний HEAD SHA; ліміт інфраструктурних повторів 2 (§11) | — |
| 8 | `inspect-pr` | стан PR, transitions, діагностика | `--pr` | read-only | — |
| 9 | `inspect-batch` | склад батчу, SHA, результати | `--batch` | read-only | — |
| 10 | `cancel-batch` | скасувати батч | `--batch`, `--reason` | лише до необоротної інтеграції (§55); після merge → `E_IRREVERSIBLE`, без часткового відкату | ⛔ |
| 11 | `flush-queue` | закрити вікно накопичення | — | ≤ 10 PR; не скасовує активний батч (§19) | — |
| 12 | `reconcile` | повна звірка з GitHub | `[--full]` | пише лише власний стан; не робить merge/deploy | — |
| 13 | `test-status` | 4 слоти + активні job | `[--job]` | read-only | — |
| 14 | `test-queue` | черга тестів + причини | — | read-only | — |
| 15 | `test-cancel` | скасувати job | `--job`, `--reason` | `TerminateJobObject`; слот звільняється лише після підтвердженого завершення дерева (§48) | ⛔ |
| 16 | `test-submit` | поставити job у чергу | `--type`, `--worktree` | команда лише з allowlist (§57); резервує N слотів до старту | — |
| 17 | `test-logs` | логи job (масковані) | `--job` | лише власний worktree агента | — |
| 18 | `worktree-list` | реєстр worktree | `[--state]`, `[--sort]` | read-only | — |
| 19 | `worktree-inspect` | деталі, розмір, блокування | `<wt-id>` | read-only | — |
| 20 | `worktree-cleanup` | предикат §37; типово dry-run | `[--id]`, `--apply` | видалення лише з `--apply`; без `--id` — усі придатні; `--force` — лише з підтвердженням власника + `worktree_cleanup_audit`; `PINNED`/dirty → `CLEANUP_BLOCKED` | ⛔ |
| 21 | `worktree-pin` | закріпити | `<wt-id>`, `--reason` | забороняє автоочищення | — |
| 22 | `worktree-unpin` | зняти закріплення | `<wt-id>` | не видаляє | — |
| 23 | `worktree-restore` | відновлення після видалення (§39) | `--session <sid>` | ідемпотентно; новий каталог + нова гілка від актуального `main` | — |
| 24 | `deployment-status` | релізи, деплої, прод-версія | `[--history]`, `[--limit]` | read-only | — |
| 25 | `pause-deployments` | зупинити чергу деплоїв | `--reason` | не перериває виконуваний деплой (§45) | — |
| 26 | `resume-deployments` | зняти паузу деплоїв | — | не ініціює повторний деплой | — |
| 27 | `rollback-release` | відкат на попередній реліз | `--to <release_id>`, `--reason` | повторна публікація артефакту **без перезбирання** → новий commit у `gh-pages` (без force push, §46); не відкочує необоротні міграції; не-предок `main` — лише з `--allow-non-ancestor` за рішенням власника | ⛔ |

Приклади: `prd hold-pr --pr 103 --reason "чекає узгодження"`; `prd worktree-cleanup --dry-run` (потім `--apply`); `prd test-submit --type pr --worktree wt-a3-T142 --pr 142`; `prd rollback-release --to rel-20261207-003 --reason DEPLOY_ROLLBACK`.

**Окремо, лише в shadow-режимі (ADR-009):** `prd merge --confirm <batch-id> --reason <text>` — єдиний дозволений спосіб записати батч у `main`, поки `auto_merge = false`. Команда не є частиною звичайного CLI-контракту §55, вимагає явного `--confirm`, людини в циклі й запису в аудит; після активації `auto_merge` вона стає недоступною.
Auth: `$h = @{ Authorization = "Bearer $(Get-Content C:\it\leonforge\infra\state\api-token)" }`; `Invoke-RestMethod http://127.0.0.1:4780/status -Headers $h`.

## 5. Метрики та звітність (§54)

Тільки з фактичних подій (`events`, `pr_transitions`, `test_jobs`, `deployments`); синтетичні значення заборонені.

| Метрика | Формула |
|---|---|
| Інтегровано PR | `count(distinct pr) where transition→MERGED` |
| Середній розмір батчу | `count(batch_members) / count(batches where state=DONE)` |
| READY→MERGED | для кожного PR `t(MERGED) − t(READY)`; p50/p95 = `nearest-rank`, `idx = ceil(q×n) − 1` на відсортованому масиві |
| Час тестів | очікування `t(start) − t(submitted)` (окремо за P0…P4); тривалість `t(finish) − t(start)` за типом перевірки |
| Завантаження слотів | `Σ(duration × reserved_slots) / (4 × довжина вікна) × 100 %` |
| Conflict rate | `count(pr where reason∈{MERGE_CONFLICT,BATCH_CONFLICT}) / count(pr entering queue)` |
| Integration failure rate | `count(batch state=FAILED) / count(batch sealed)` |
| Deploy success rate | `count(deployment state=DEPLOYED) / count(deployment attempts)` |
| Rollback count | `count(release.rollback)` |
| Повернуто агентам | `count(transition→FIX_REQUIRED)`, також на 100 інтегрованих PR |
| Повторні / перевикористані | `count(test_jobs where attempt > 1)`; `count(results_cache hit) / count(job submissions)` |
| Видалені worktree / диск | `count(worktrees state=REMOVED)`, `Σ size_mb at removal` |

**Шаблон тижневого звіту** (`prd status --metrics --week`) — 14 рядків:
```markdown
# PR Dispatcher — тиждень 2026-12-01 … 2026-12-07
Інтегровано PR: 14 · батчів: 5 · медіана READY→MERGED: 42 хв · інцидентів: 2
| Метрика | Значення | Попередній тиждень | Тренд |
|---|---|---|---|
| Інтегровано PR | 14 | 11 | ↑ |
| Середній розмір батчу | 2.8 | 2.4 | ↑ |
| READY→MERGED p50 | 42 хв | 55 хв | ↑ |
| READY→MERGED p95 | 2 г 10 хв | 3 г 05 хв | ↑ |
| Очікування тестів p50 | 4 хв | 6 хв | ↑ |
| Завантаження слотів | 61 % | 52 % | ↑ |
| Conflict rate | 7 % | 12 % | ↑ |
| Integration failure rate | 20 % | 33 % | ↑ |
| Deploy success rate | 100 % | 83 % | ↑ |
| Rollback | 0 | 1 | ↑ |
| Повернуто агентам | 3 | 5 | ↑ |
| Повторні перевірки | 6 | 9 | ↑ |
| Перевикористання результатів | 18 % | 9 % | ↑ |
| Видалено worktree / ГБ | 4 / 7.2 | 0 / 0 | → |
## Аномалії та дії
- 2026-12-04: батч 003 — 2 послідовні `CI_INFRASTRUCTURE_FAILURE` (нестача RAM).
- [ ] W2: Playwright-таймаут 20 хв → 12 хв. [ ] Перевірити ліміт слотів на `build`.
```
Генерація: `prd status --metrics --from 2026-12-01 --to 2026-12-07 --format md > report.md` (ідемпотентно, з `events`, без кешу); HTML-версія — `node dist\report.js --format html` (TEST-PLAN).

## 6. Інцидент-плейбуки (PowerShell)

### (a) Поганий реліз на production → відкат
1. `prd pause-deployments --reason "bad release"` → `{"paused":true}`; зупиняє **нові** деплої, поточний не перериває (§45).
2. `prd deployment-status --history --limit 5` → знайти підозрілий `DEPLOYED` і попередній `DEPLOYED`; зафіксувати обидва SHA.
3. `(Invoke-WebRequest https://leonforge.com -UseBasicParsing).StatusCode` → `200`; `Resolve-DnsName leonforge.com` → A/CNAME на GitHub Pages.
4. `prd rollback-release --to rel-20261207-002 --reason BAD_RELEASE` → `{"deployment_id":"dep-…","state":"DEPLOYING"}` (ціль мусить бути предком `main`, інакше `E_NON_ANCESTOR`).
5. Дочекатися `state=DEPLOYED` (`prd deployment-status`), потім `gh api repos/pampukhaleo/pampukha-web-space/commits/gh-pages --jq .sha` — **новий** commit, історія не переписана (без force push, §46).
6. Smoke: `200` + очікуваний маркер у HTML + `production.version` = відкочений SHA; `prd resume-deployments`; задача агенту-власнику зламаного батчу; `DEPLOY_ROLLBACK` у `events`.
Очікувано: ≤ 10 хв до відновлення. При невдачі кроку 5 — **не** `git push --force` (заборонено), а `prd pause` + ескалація власнику.
### (b) Диспетчер завис
`prd status` (таймаут або `E_RECOVERING` > 5 хв) → `Get-Content state\logs\prd-*.log -Tail 80` → `Get-Process -Id <pid> | Select CPU,StartTime` → рестарт (§2) → `prd reconcile` → `prd test-status` (усі слоти або `FREE`, або з живим PID). Очікувано: `recovery.completed=true`, `slots.used ≤ 4`, 0 нових `ORPHANED_JOB`.
### (c) Черга тестів голодує
`prd test-queue` → причина: `NO_FREE_SLOTS` (4 довгі `build`) → перевірити `stale heartbeat` у `test-status`; `PAUSED` → `prd resume`; `BLOCKED_BY_DEPLOY_LOCK` → `prd deployment-status`; `DISK_CRITICAL` → (e). `test-cancel` лише для завислих (heartbeat > 5 хв **і** процесу немає). Очікувано: `NO_FREE_SLOTS` зникає за 1 цикл, 0 job довше за `timeout`.
### (d) GitHub rate limit
`prd status` → `github.rate_limit.remaining`/`reset` → `prd pause --reason "rate limit"` → дочекатися `reset` (≤ 1 запит/хв) → перевірити, що polling не дублюється (`last_reconcile_at` монотонний) → `prd resume`. Очікувано: `403/429` у логах припиняються, backoff+jitter активний (§17).
### (e) Worktree розростається / диск
`Get-PSDrive C | Select Used,Free` → `prd worktree-list --sort size` → `prd worktree-cleanup --dry-run` (перелік кандидатів і причин) → `prd worktree-cleanup --apply` → повторно `Get-PSDrive C`. Пороги §41: < 30 GB попередження, < 15 GB критично (нове не стартує). **Ніколи** не видаляти `C:\it\leonforge\repo`, `PINNED` або `CLEANUP_BLOCKED`. Очікувано: вільно > 30 GB, 0 видалених `PINNED`/dirty.
### (f) Агент застряг у FIX_REQUIRED
`prd inspect-pr 142` → `fix_attempts`; якщо ≥ `agent_fix_attempt_limit` (3, §29) → `prd hold-pr --pr 142 --reason "escalated"` → призначити іншого агента + `dsh headless` з повним діагностичним пакетом (ADR-010) → `prd release-pr --pr 142` після підтвердження. Очікувано: новий `attempt_no`, PR повертається в `QUEUED` після зелених checks.
### (g) Production недоступний
`(Invoke-WebRequest https://leonforge.com -UseBasicParsing)` → код; `Resolve-DnsName leonforge.com`; `gh api repos/pampukhaleo/pampukha-web-space/pages` → `status`/`cname`; `prd deployment-status`. Причина — реліз → (a); GitHub Pages/DNS → зовнішній інцидент: `prd pause-deployments` і чекати, без «лікувальних» деплоїв. Очікувано: `200` і `production.version` = останній `DEPLOYED`.

## 7. Власність і межі автономії

| Автономно (без людини) | Лише з людиною |
|---|---|
| ретрай перевірок (≤ 2, §11), повторний батч, повернення PR агенту, очищення безпечного worktree, реліз+deploy зеленого батчу (після shadow), відкат релізу (за `auto_rollback`) | force push/reset `main`, видалення `PINNED` worktree, необоротна міграція БД і її відкат, зміна required checks/ruleset, ротація секретів, `cancel-batch` після merge, ручний bypass `main` |

**Пороги ескалації:** 3 невдалі спроби агента; 2 послідовні `CI_INFRASTRUCTURE_FAILURE`; 2 послідовні невдалі deployment; диск < 15 GB після очищення; `UNAUTHORIZED_MAIN_WRITE`; секрет у логах/PR/артефакті; `AUDIT_TAMPER`; READY > 60 хв за вільних слотів (§73).
**ПОВИННА НЕ робити без людини:** `force push`/`reset main`, `push --force` у `gh-pages`, видаляти `PINNED`/некерований worktree, відкочувати необоротні міграції, змінювати required checks чи власні правила, піднімати ліміт воркерів > 4.

## 8. Планування потужності

```powershell
Get-Counter '\Processor(_Total)\% Processor Time' -SampleInterval 1 -MaxSamples 5 |
  Select -Expand CounterSamples | Measure-Object -Property CookedValue -Average
$os = Get-CimInstance Win32_OperatingSystem
"RAM free: {0:N1} GB / {1:N1} GB" -f ($os.FreePhysicalMemory/1MB), ($os.TotalVisibleMemorySize/1MB)
Get-PSDrive C | Select-Object @{n='FreeGB';e={[math]::Round($_.Free/1GB,1)}}
prd test-status   # фактичне споживання на слот
```
Норма: CPU < 70 % (5-хв середнє), RAM free > 4 GB, диск > 30 GB. За навантаження — тимчасово знизити паралелізм: `infra\pr-dispatcher\global.toml` → `max_concurrent_test_workers = 2`, рестарт (§2). **Правило:** ліміт може тимчасово **знижуватися** (4 → 3 → 2 → 1), але ПОВИНЕН НЕ перевищувати 4 ніколи й нічим: `config.assertInvariants()` відхиляє `> 4` (`config_invalid`) і не дає послабити проєктним профілем (§58).

## 9. Перенесення на інший проєкт (§59)

| Категорія | Що це |
|---|---|
| Копіювати як є | `infra/pr-dispatcher/**` (код, `dist`, `bin\prd.cmd`), `infra/runhost/**`, `docs/pr-dispatcher/*.md` як шаблон, `AGENTS.md`, `.github/pull_request_template.md`, 8 лейблів, схема SQLite |
| Проєктно-специфічне (переписати) | `repo/pr-dispatcher.toml` (required_checks, гілки, deploy-команда, `CNAME`, health URL, міграції), allowlist команд (§57), `.env.example` |
| Машинно-специфічне (не копіювати ніколи) | `infra/state/**` (БД, логи, токени, `github-app\*.pem`), PID/lock, `worktrees/**`, Task Scheduler task, шляхи `C:\it\leonforge\…`, порт 4780, `.env`, `prd.db` |

Чекліст: 1) новий каталог `infra` + `global.toml`; 2) `pr-dispatcher.toml` під новий репозиторій; 3) `dotnet publish` для `runhost`; 4) новий GitHub App (або PAT) зі scoped installation; 5) `prd reconcile --full` у shadow (ADR-009); 6) 20 батчів shadow → `auto_merge`; 7) задача Task Scheduler з іншим ім'ям; 8) оновити §59-документи під нові команди перевірок.

## 10. Супровід документації

| Зміна в коді | Оновлюється в тому ж PR |
|---|---|
| стан PR/переходи, `reason_code` | `STATE-MACHINE.md`, `DISPATCHER-RULES.md` |
| батчинг, вікна, розмір | `DISPATCHER-RULES.md` |
| слоти, черга, пріоритети, job-поля | `LOCAL-TEST-SCHEDULER.md`, цей файл §3–5 |
| TTL/очищення/відновлення worktree | `WORKTREE-LIFECYCLE.md`, `DISK-MANAGEMENT.md` |
| деплой, реліз, rollback | `DEPLOYMENT.md`, §6 |
| повноваження, секрети, ruleset | `SECURITY.md` (+ новий ADR, якщо змінюється рішення) |
| команди CLI/API | цей файл §4 **і** `AGENTS.md` §4 |
| нове архітектурне рішення | новий ADR у `DECISIONS.md` (старі не редагуються) |

**Гейт істинності** (`AGENTS.md` §8): PR, що змінює поведінку інфраструктури без відповідного документа, отримує `reason_code=DOCS_MISSING` і `hold-pr`; `prd/typecheck` + `prd/build` не компенсують відсутню документацію. Ревізія — наприкінці кожної хвилі (W0–W6) і перед зняттям shadow.
