# LOCAL TEST SCHEDULER — нормативна специфікація

Призначення: єдина програмна (не LLM) точка запуску всіх тестових процесів на локальній машині, яка тримає `MAX_CONCURRENT_TEST_WORKERS = 4` кодом, а не текстом документа.
Суміжні документи: [MASTER-PLAN.md](./MASTER-PLAN.md) §6–11, §30–32, §47–50, §60–64 · [ARCHITECTURE.md](./ARCHITECTURE.md) §3–6 (інваріанти 1, 4, 5) · [DECISIONS.md](./DECISIONS.md) ADR-002…006, ADR-012, ADR-013 · [CI-PROVIDERS.md](./CI-PROVIDERS.md) §3 · [RECOVERY.md](./RECOVERY.md) §4 · [OPERATIONS.md](./OPERATIONS.md) §4 · [GAP-ANALYSIS.md](./GAP-ANALYSIS.md) §2 · [TEST-PLAN.md](./TEST-PLAN.md).

Ключові слова MUST / MUST NOT / SHOULD / MAY — за RFC 2119. `§N` — розділ MASTER-PLAN.md, якщо не вказано інше. «Хвиля» — W0–W6 за [WORK-BREAKDOWN.md](./WORK-BREAKDOWN.md).

## 1. Призначення і межа відповідальності

- LTS (Local Test Scheduler) MUST бути єдиним механізмом запуску тестових процесів (§8, §66). Агент, скрипт, CI-адаптер і сам диспетчер MUST NOT запускати тести напряму.
- LTS — детермінований код (`scheduler` + `runner` у `C:\it\leonforge\infra\pr-dispatcher\src\`), MUST NOT звертатися до LLM для рішень про слоти, пріоритет, таймаут, retry чи публікацію статусу.
- LTS MUST: приймати заявку, вести чергу, атомарно резервувати N слотів, запускати процес у Job Object, вести heartbeat/lease/fencing, застосовувати timeout, підтверджувати звільнення слотів фізично, кешувати й дедуплікувати, писати логи/артефакти, виявляти обхід, віддавати evidence (результат, лог, статус).
- LTS MUST NOT: змінювати код продукту, вирішувати що мержити, вимикати або послаблювати required checks, публікувати зелений статус без фактичного прогону, зупиняти чужі (не свої) процеси, мати production-секрети (§56) або виконувати тести проти production (§10, `allow_production_tests = false`).
- Межа: рішення «що тестувати і коли» належить диспетчеру/Watcher-у; LTS виконує подану заявку й повертає факт. LTS не вирішує, чи PR готовий (§15) і не інтерпретує бізнес-сенс падіння.

## 2. Модель даних завдання

Одна сутність — `test_jobs` (SQLite WAL, ADR-004); переходи — `job_transitions`; слоти — `test_slots`; порти — `test_ports`.

| Поле | Тип | Джерело значення |
|---|---|---|
| `job_id` | TEXT PK, UUIDv7 | Генерує LTS при `POST /jobs`; монотонний за часом |
| `repo_id` | TEXT, FK `repositories` | Профіль проєкту (`repo/pr-dispatcher.toml`), не від агента |
| `task_id` | TEXT | Реєстр задач оркестратора; передає агент у запиті |
| `agent_id` | TEXT | Реєстр агентів; мапиться з автентифікованого запиту, не з тіла |
| `session_id` | TEXT NULL | DSH-сесія агента (`PRD_SESSION_ID` у його оточенні) |
| `worktree_id` | TEXT FK `worktrees` | Worktree Manager; шлях валідується проти реєстру |
| `pr_number` | INTEGER NULL | З запиту або з `pull_requests` за гілкою worktree |
| `batch_id` | TEXT NULL | Batch Builder — лише для інтеграційних перевірок (§30) |
| `commit_sha` / `tree_sha` | TEXT(40) | `git rev-parse HEAD` / `HEAD^{tree}` на submit; SHA перевіряється повторно на старті |
| `working_dir` | TEXT | Абсолютний шлях; MUST бути під `C:\it\leonforge\worktrees\` |
| `check_context` | TEXT | `prd/typecheck`, `prd/lint`, `prd/build`, `prd/routes`, `prd/secrets`, `prd/unit`, `prd/e2e` |
| `test_command` | TEXT | Лише з allowlist реєстру перевірок ([CI-PROVIDERS.md](./CI-PROVIDERS.md) §3.1); ніколи з PR (§57) |
| `test_type` | TEXT enum | Похідне: `static`, `build`, `unit`, `e2e`, `integration`, `smoke` |
| `priority` | INTEGER 0…4 | Політика диспетчера/запитувача; P0 лише в аварійному режимі |
| `required_slots` | INTEGER 1…4 | З визначення перевірки в реєстрі (§4), не з запиту |
| `timeout_s` | INTEGER | З реєстру; MUST NOT перевищувати класову стелю §8 |
| `env_hash` / `config_hash` / `lockfile_hash` | TEXT(64) | sha256 whitelist-оточення / `pr-dispatcher.toml` + реєстру / активного lock-файлу |
| `cache_key` | TEXT(64) NULL | Формула §9; NULL для некешованих типів |
| `state` | TEXT enum | §5; індекс `(state, priority)` |
| `submitted_at` / `started_at` / `finished_at` | TEXT ISO-8601 UTC | LTS |
| `exit_code` / `failure_class` | INTEGER / TEXT NULL | runhost; `APP`, `INFRA`, `TIMEOUT`, `CANCELLED`, `POLICY` |
| `infra_retry_count` | INTEGER DEFAULT 0 | LTS, максимум 2 (§8) |
| `fencing_token` | INTEGER UNIQUE | Монотонний лічильник `fencing_seq` (§7) |
| `lease_expires_at` / `heartbeat_at` | TEXT NULL | LTS: 60 с / 10 с (§8) |
| `runhost_pid` / `job_handle` | INTEGER / TEXT NULL | runhost на `STARTING`; основа для перевірки «живий чи ні» |
| `port_base` | INTEGER NULL | Алокатор, діапазон 4900–4999 (§6) |
| `temp_dir` / `log_path` / `artifact_dir` | TEXT | Похідні від `job_id` (§6) |
| `dedup_parent_id` | TEXT NULL FK | Заповнюється, коли заявку приєднано до наявної (§9) |

Інваріанти схеми: `CHECK (required_slots BETWEEN 1 AND 4)`, `CHECK (priority BETWEEN 0 AND 4)`, `UNIQUE (fencing_token)`. Результат валідний **лише** для кортежу `(repo_id, commit_sha, tree_sha, config_hash, lockfile_hash, env_hash, check_context)` (ARCHITECTURE, інваріант 5).

Слоти як окремі сутності: 4 рядки `test_slots(n)` зі станом `FREE`, `BUSY_VERIFIED`, `BUSY_UNKNOWN` ([RECOVERY.md](./RECOVERY.md) §4); job займає рівно `required_slots` рядків, тому `busy_verified + busy_unknown + free = 4` перевіряється в тій самій транзакції, що й резервування (§3).

## 3. Пул слотів

- Ліміт — константа коду `MAX_CONCURRENT_TEST_WORKERS = 4`, не поле користувацького конфігу. Конфіг MAY лише тимчасово зменшувати `effective_limit` (1…4); значення > 4 MUST валити `config.assertInvariants()` і старт сервісу (§58).
- Задача резервує `required_slots` **атомарно до** старту. Часткове резервування (1 з 2) заборонене.
- Облік слотів — у трьох станах ([RECOVERY.md](./RECOVERY.md) §4): `FREE`, `BUSY_VERIFIED`, `BUSY_UNKNOWN`. Інваріант: `busy_verified + busy_unknown + free = 4` завжди; `effective_capacity = 4 − count(BUSY_UNKNOWN)`.
- Резервування MUST NOT утримуватися в стані очікування: `RESERVED` MUST перейти в `RUNNING` за `START_GRACE_S = 15`, інакше слоти звільняються (після підтвердження нуля процесів), job → `INFRA_ERROR` (§9: не резервувати невикористовувані слоти).
- Пріоритети P0–P4 (§9) з aging; за рівного score — FIFO (`submitted_at`, далі лексикографічно `job_id`).
- Preemption MUST NOT виконуватися: поява P0 не зупиняє працюючий job (§9).
- Окремого пулу на проєкт/репозиторій/агента/провайдера MUST NOT існувати (§6, §13).

Формула обчислюється в момент рішення (без таймерів — відтворювано з FakeClock):

```
base  = {P0:800, P1:600, P2:420, P3:260, P4:120}
aged  = min(240, floor(wait_s / 60) * 20)       # AGING_INTERVAL_S=60, AGING_STEP=20, стеля 240 (12 хв)
score = base[p] + aged
if wait_s >= 1800 and no QUEUED job of class P0/P1:  score = max(score, 601)   # HARD_STARVATION_S=1800
```

| Клас (§9) | base | 0 хв | 7 хв | 12 хв (стеля aging) | 30 хв (без P0/P1 у черзі) |
|---|---|---|---|---|---|
| P0 аварійне виправлення production | 800 | 800 | 940 | 1040 | 1040 |
| P1 інтеграційний батч | 600 | 600 | 740 | 840 | 840 |
| P2 фінальне тестування PR | 420 | 420 | 560 | 660 | 660 |
| P3 тестування в розробці | 260 | 260 | 400 | 500 | 601 |
| P4 фонові/необов'язкові | 120 | 120 | 260 | 360 | 601 |

Наслідки, які MUST виконуватись: на 7 хв P4 наздоганяє **свіжий** P3 (260 = 260, за рівного score вирішує FIFO — старіший P4 іде першим); P4 не обганяє свіжий P2 до 30 хв (360 < 420); на 30 хв P4 отримує 601 і обганяє будь-який свіжий P2–P4, але лише коли в черзі немає P0/P1. Гарантія: жоден job не чекає довше за «30 хв + один оборот слотів», якщо не надходять P0/P1; aging монотонний за `wait_s` і обчислюється лише з `submitted_at` та `now` — детерміновано для тестів (A61-02).

Head-of-line для багатослотових задач: якщо голова черги потребує `N > free`, LTS SHOULD притримати старти менших задач, щоб накопичити слоти; якщо голова чекає так > `DRAIN_GRACE_S = 120`, притримування MUST увімкнутися (інакше 2-слотова e2e-задача не стартує ніколи). Накопичення не резервує слоти й не порушує «без простою».

```
loop кожні 250 мс (або після події submit/finish):
  if paused or bypass_lock: return                      # §10: обхід = пауза нових стартів
  free = effective_capacity - sum(running.required_slots)
  q = SELECT * FROM test_jobs WHERE state='QUEUED' ORDER BY score DESC, submitted_at, job_id
  head = q[0]; drain = head.required_slots > free and now - head.head_since >= 120 s
  for job in q:
      if job.required_slots > free: continue
      if drain and job != head and job.required_slots < head.required_slots: continue
      BEGIN IMMEDIATE
        free_now = effective_capacity - SUM(reserved_slots)   -- перерахунок під локом
        ASSERT free_now >= job.required_slots                 -- ARCHITECTURE інваріант 1
        job.state='RESERVED'; job.fencing_token=next_fence(); job.lease_expires_at=now+60s
        job.slot_state='BUSY_VERIFIED'
        INSERT INTO test_slots(job_id, n) VALUES ...           -- рівно required_slots рядків
        INSERT INTO job_transitions(reason='SLOTS_ACQUIRED')
      COMMIT
      free -= job.required_slots
      runner.start(job)                                    -- RESERVED → STARTING → RUNNING
```

## 4. Внутрішній паралелізм

- `required_slots` оголошує **визначення перевірки в реєстрі**, а не агент і не PR. Агент обирає лише `check_context` (`--type`).
- LTS MUST інжектувати фактичну паралельність фреймворку: `VITEST_MAX_THREADS`, `PLAYWRIGHT_WORKERS`, `JEST_MAX_WORKERS`, `--concurrency`, `RAYON_NUM_THREADS`, `-j` — рівно `required_slots` (§7).
- Matrix jobs і паралельні стадії MUST розбиватися на окремі jobs (`check_context#<matrix-key>`), а не виконуватись одним job (§7).
- Службові процеси (Chromium, worker-пул vite) не є окремими тестовими воркерами, але враховуються в контролі ресурсів (§7).

| Перевірка | `required_slots` | Обґрунтування |
|---|---|---|
| `prd/typecheck`, `prd/lint`, `prd/routes`, `prd/secrets` | 1 | Один послідовний процес (реєстр CI-PROVIDERS §3.1) |
| `prd/unit` (vitest, threads=1) | 1 | Один тестовий потік |
| `prd/e2e` (Playwright `workers=2`) | 2 | Два браузерні воркери = два глобальні слоти |
| `prd/build` (`vite build` + puppeteer prerender) | 1 | Один воркер; дочірній Chromium — службовий процес, не воркер (§7) |

Ресурсомісткі складання обмежуються **окремо** (§9), не додатковими слотами: `resource_class = heavy`, `max_concurrent_heavy = 1` — другий build чекає, навіть коли є вільні слоти (`blocked_reason = HEAVY_CLASS_BUSY`).

Виявлення недозаявленого паралелізму (MUST, не «на віру»):
1. runhost віддає `ActiveProcesses` раз на 1 с; LTS рахує пік одночасно активних **тестових** процесів і сумарний CPU.
2. Пік > `required_slots` **і** CPU ≥ 1.5 × `required_slots` ядро-секунд за 60 с → фіксується `UNDER_DECLARED_PARALLELISM`.
3. Наслідок: job → `FAILED`, `failure_class = POLICY`, статус **не публікується**, `incident`, визначення перевірки блокується до виправлення реєстру; повтор → `MANUAL_INTERVENTION`.
4. Прапорці `--workers=N`, `-j N`, `--maxWorkers=N` з N > `required_slots` MUST відхилятися на валідації реєстру — команди фіксовані allowlist-ом (§57).

## 5. Життєвий цикл job

Стан живе в `test_jobs.state` (єдине джерело істини, ADR-004); кожен перехід — рядок у `job_transitions` (`from`, `to`, `reason_code`, `actor`, `fencing_token`, `at`).

`QUEUED → RESERVED → STARTING → RUNNING → FINISHING → {PASSED, FAILED, CANCELLED, TIMED_OUT, INFRA_ERROR}`

| З | До | Тригер | Guard у тій самій транзакції |
|---|---|---|---|
| — | `QUEUED` | `POST /jobs` | Валідний worktree/SHA і allowlist-команда; вільні слоти на цьому кроці не потрібні |
| `QUEUED` | `RESERVED` | цикл слотів §3 | `free_now ≥ required_slots`, `paused = false`, `bypass_lock = false` |
| `QUEUED` | `CANCELLED` | `test-cancel` | Процес ще не створено |
| `RESERVED` | `STARTING` | `runner.start()` | `now − reserved_at ≤ 15 s`, lease активний, SHA не змінився |
| `RESERVED` | `INFRA_ERROR` | grace вичерпано / runhost не піднявся | Нуль процесів підтверджено перед звільненням |
| `STARTING` | `RUNNING` | runhost `{"ev":"started"}` | Job Object створено, `job_handle` записано, fencing збігається |
| `STARTING` | `INFRA_ERROR` | старт не підтверджено за 30 с | Те саме підтвердження |
| `RUNNING` | `FINISHING` | exit / timeout / cancel / втрата lease | Причина фіксується в переході |
| `FINISHING` | `PASSED` \| `FAILED` | `{"ev":"exited","code":0\|≠0}` | `ActiveProcesses == 0` **і** exit code отримано від runhost |
| `FINISHING` | `TIMED_OUT` | grace 10 с після timeout | `ActiveProcesses == 0` після `TerminateJobObject` |
| `FINISHING` | `CANCELLED` | `test-cancel` під час роботи | Те саме підтвердження |
| `FINISHING` | `INFRA_ERROR` | немає exit code / збій runhost / втрата lease | Підтверджено фізичну відсутність процесів |
| `RUNNING`/`FINISHING` | `BUSY_UNKNOWN` (слот) | втрата lease без підтвердження | Слот лишається зайнятим, `effective_capacity` зменшується |
| будь-який | `MANUAL_INTERVENTION` | порушення інваріанта / невідомий стан | Лише власник; слоти не звільняються до підтвердження |

Атомарність: `UPDATE test_jobs SET state=?, version=version+1, fencing_token=? WHERE id=? AND state=? AND fencing_token=?` з вимогою `changes() = 1`; інакше транзакція відкочується й подія не пишеться. Термінальні стани MUST досягатися лише через `FINISHING` — саме там підтверджується звільнення слотів (§7).

## 6. Ізоляція оточення (§10)

- `C:\it\leonforge\tmp\jobs\<job_id>\` — унікальні `TMP`/`TEMP`, `HOME`, `XDG_*`; створюється до старту, ACL лише власник.
- Логи: `C:\it\leonforge\infra\state\logs\jobs\<job-id>.log` (combined, маскований) + `.stdout.log`/`.stderr.log`; стрімить runhost, шлях = `target_url` статусу.
- Артефакти: `C:\it\leonforge\infra\state\artifacts\jobs\<job_id>\` — незалежні результати складань, Playwright `test-results/`, скріншоти, трейси, `junit.xml`.
- Порти: пул 4900–4999, атомарне захоплення рядка в `test_ports`; job отримує `PORT_BASE` і MAY займати `PORT_BASE … PORT_BASE+9` (`port_span ≤ 10`), env `PORT`, `PRD_TEST_PORT_BASE`. 4 job × 10 < 100 → конфлікт неможливий (A61-17).
- Тестові БД: MUST бути локальними (`127.0.0.1`), ім'я `prd_test_<job_id[0:8]>`. Production Supabase MUST NOT використовуватись (§10): LTS вирізає з оточення `VITE_SUPABASE_*`, `SUPABASE_*`, `*_PROD_*` і будь-який URL, що збігається з production-хостом проєкту; спроба підставити production-URL → відмова `POLICY` **до** старту.
- Cleanup: після підтвердженого `FINISHING` — видалення `tmp\jobs\<job_id>` (3 спроби, backoff 5/25/125 с); невдача → `CLEANUP_BLOCKED` + incident (слоти вже звільнені). Логи — 30 днів, артефакти — 14 днів; терміни зафіксувати разом із baseline диска (відкрите рішення OD-2, owner: owner, W0-08).
- Один job MUST NOT писати в каталог іншого job або в робочу копію `C:\it\leonforge\repo` (вона некерована, ADR-007).

## 7. Контроль процесів на Windows (§8, §48)

- Запуск — лише через `runhost` (.NET 10, ADR-005): Job Object з `JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE`, `JOB_OBJECT_LIMIT_ACTIVE_PROCESS = 64`, `JOB_OBJECT_LIMIT_PROCESS_MEMORY` (8 GiB). Команда — дочірній процес runhost усередині Job Object.
- `KILL_ON_JOB_CLOSE` гарантує: закриття хендла (у т.ч. аварійна смерть runhost) знищує все дерево — «втеча» дочірніх процесів неможлива.
- Протокол (JSON-рядки): `started{pid,handle,fencing}` · `heartbeat{active,cpu_ms,rss_mb}` · `exited{code}` · `terminated{active_after}`.
- Звільнення слота MUST відбуватися лише після фізичного підтвердження: `QueryInformationJobObject(JobObjectBasicAccountingInformation).ActiveProcesses == 0` плюс повторна перевірка через 1 с (`TotalProcesses` не зростає), або недійсний хендл (власник завершився → `KILL_ON_JOB_CLOSE`). Exit code без нуля активних процесів підставою не є (§10, §48).
- Слоти MUST NOT звільнятися за фактом timeout, закінчення lease або відсутності heartbeat (§48).
- Heartbeat 10 с (prd → runhost ping; runhost → prd метрики). Lease 60 с. 6 пропущених ping → lease втрачено.
- Втрата heartbeat/lease: спершу `TerminateJobObject`; якщо runhost недоступний — власний `--orphan-timeout 60` (без ping від prd він сам завершує дерево й виходить). Поки зупинка не підтверджена, слот → `BUSY_UNKNOWN` (`unknown_since`), `effective_capacity` зменшується, спроба зупинки дозволена після `slot_unknown_grace_seconds = 120`; понад `slot_unknown_escalation_minutes = 30` → incident `HIGH` власнику ([RECOVERY.md](./RECOVERY.md) §4).
- Fencing token: монотонний `INTEGER`, видається при `RESERVED`. Кожна операція, що змінює слоти/стан (heartbeat ack, exit report, free), MUST нести токен; store відхиляє токен, менший за збережений. Застарілий екземпляр prd після рестарту не може звільнити чужі слоти або зафіксувати merge (§48).
- prd керує **лише** власними Job Object; чужі процеси не завершуються ніколи (§8).

## 8. Timeout, heartbeat, retry

| Параметр | Значення | Примітка |
|---|---|---|
| `heartbeat_interval_s` | 10 | Менше — шум, більше — пізнє виявлення |
| `lease_timeout_s` | 60 | 6 пропущених heartbeat |
| `start_grace_s` / `terminate_grace_s` | 15 / 10 | `RESERVED → RUNNING` / сигнал → `TerminateJobObject` |
| `test_timeout_s` | 1200 (20 хв) | Класова стеля для test-типів |
| `build_timeout_s` | 1500 (25 хв) | Класова стеля для `build` |
| `infrastructure_retry_limit` | 2 | ≤ 3 спроб усього |
| `retry_backoff_s` | 15, 45 | Лише для `INFRA`/`TIMEOUT` |

Це **стелі класів**; конкретна перевірка MAY мати менший timeout у реєстрі ([CI-PROVIDERS.md](./CI-PROVIDERS.md) §3.1: `typecheck`/`lint` 300 с, `routes`/`secrets` 120 с, `build` 1200 с), але MUST NOT перевищувати стелю — валідація реєстру відхиляє такий конфіг.

- Timeout: grace 10 с → `TerminateJobObject` → підтвердження нуля процесів → `TIMED_OUT`, `failure_class = TIMEOUT`.
- Автоматичний retry — **лише** `failure_class = INFRA` (runhost не піднявся, втрачено lease, збій диска/порту), не більше 2 разів (§11), backoff 15/45 с.
- Відтворювані помилки застосунку (`APP`: compile/lint/test failure) MUST NOT ретраїтися автоматично (§11) — повертаються агенту як `FIX_REQUIRED` з логом; повторний прогін лише для **нового** SHA або явною командою оператора.
- Повторний прогін того самого SHA створює **новий** `job_id` (історія зберігається); `infra_retry_count` успадковується лише для інфраструктурних повторів.

## 9. Кеш і дедуплікація (§11)

```
cache_key = sha256_hex([ repo_id, commit_sha, tree_sha, config_hash, lockfile_hash,
                         env_hash, check_context, command_version, os_arch, node_version ]
                       .join("\n"))
```

- Перевикористання результату дозволене **лише** за повної рівності всіх компонент (довідна еквівалентність, §11). Зміна коду → інший `tree_sha` → інший ключ, тому зелений статус для зміненого коду неможливий конструктивно.
- Кешуються `typecheck`, `lint`, `routes`, `secrets`, `build`. `e2e`/`integration`/`smoke` не кешуються (еквівалентність ізольованого оточення не доводиться).
- TTL — 7 днів; інвалідація також при зміні `config_hash`, версії інструмента (node/npm/eslint/vite/tsc), `command_version`, схеми allowlist. Запис зберігає `exit_code`, `failure_class`, `log_path`.
- Дедуп: якщо job з тим самим `cache_key` уже в `QUEUED`/`RUNNING`/`FINISHING`, нова заявка MUST NOT створювати другий прогін — приєднується (`dedup_parent_id`), отримує той самий результат і **не** займає слот (`blocked_reason = DEDUPED`). Лише в межах одного `repo_id` і лише для кешованих перевірок.
- Після зміни SHA кеш не діє автоматично: для required-статусу батчу перевикористання MUST перевірятися проти поточного `HEAD` (§15, `require_current_ci = true`).
- Кожне перевикористання пише `job_transitions.reason_code = 'CACHE_HIT'` з джерелом `dedup_parent_id` і інкрементує метрику `reused_results` (§54).

## 10. Виявлення обходу планувальника (§8)

- Сканер (кожні 30 с) читає `Win32_Process` через CIM: `ProcessId, ParentProcessId, Name, CommandLine, CreationDate`. Перетин **двох** умов: (а) відомий тестовий бінарник (`node.exe`, `npm.cmd`, `npx.cmd`, `pnpm.exe`, `tsc.exe`, `eslint.exe`, `vite.exe`, `dotnet.exe`); (б) командний рядок містить сигнатуру перевірки (`vitest`, `playwright test`, `eslint`, `tsc -b`, `vite build`, `generate-routes`) **і** шлях під `C:\it\leonforge\worktrees\` або зареєстрованим коренем репозиторію.
- Керований = корінь ланцюжка `ParentProcessId` належить Job Object, створеному prd. Інакше — **порушення**, навіть якщо запущено вручну тим самим агентом.
- Дія: (1) `bypass_lock = true` — нові старти призупиняються, працюючі job продовжуються; (2) рядок у `violations` (`pid`, хеш командного рядка, ланцюжок батьків, `worktree_id`, `agent_id` за можливості, `at`); (3) подія Watcher-у агенту-порушнику; (4) `POST /jobs` повертає `409 BYPASS_LOCKED` з посиланням на порушення.
- LTS MUST NOT завершувати виявлені процеси (§8: «не завершувати довільні користувацькі процеси без надійної ідентифікації»). Завершуються виключно процеси власних Job Object.
- Повторне порушення з тим самим відпечатком протягом 10 хв → `MANUAL_INTERVENTION` + повідомлення власнику. Зняття `bypass_lock` — лише `POST /control/resume --reason` (`prd resume`) з журналюванням.
- Результат прогону поза LTS MUST NOT публікуватися як статус (§32: не підміняти реальні результати фіктивними зеленими).

## 11. API та CLI (§8, §55)

Усі ендпоінти, крім `GET /healthz`, вимагають `Authorization: Bearer $PRD_API_TOKEN` ([SECURITY.md](./SECURITY.md) §8.2).

```
POST /jobs                {repo_id, worktree_id, check_context, priority?, pr_number?, batch_id?, commit_sha?, session_id?}
  → 202 {job_id, state:"QUEUED", queue_position, required_slots, estimated_start_s, cache_hit|null}
  → 200 {job_id, state, cache_hit:{source_job_id, finished_at}}        # кеш/дедуп, слот не зайнято
  → 409 {code:"BYPASS_LOCKED"|"WORKTREE_BUSY"|"POLICY_REFUSED", detail, doc_url}
GET  /jobs/{id}           → {job{…§2…}, slots:[1,2], heartbeat:{age_s, active_processes}, lease:{expires_at},
                             result:{passed, exit_code, failure_class, duration_s}, log_url, artifact_dir}
GET  /logs/{id}           → text/plain (переглядач для target_url; маскований)
POST /jobs/{id}/cancel    {reason}                    → {job_id, state:"CANCELLED"|"FINISHING"}
POST /jobs/{id}/retry     {mode:"infra"|"manual"}      → {job_id:"<новий>", parent_job_id, infra_retry_count}
GET  /slots               → {limit:4, effective_capacity, free, busy_verified, busy_unknown,
                             slots:[{n, job_id, repo_id, agent_id, pr_number, check_context, command,
                                     started_at, elapsed_s, priority, log_url}]}
GET  /queue               → {items:[{job_id, priority, score, wait_s, required_slots, position, blocked_reason}]}
GET  /status | GET /healthz → діагностика | {"ok":true} (без токена й без деталей)
POST /control/pause | /resume | /limit {value:1..4} | /reconcile
```

`blocked_reason` — з фіксованого переліку: `NO_FREE_SLOTS`, `NEEDS_N_SLOTS`, `HEAVY_CLASS_BUSY`, `BLOCKED_BY_DEPLOY_LOCK`, `DISK_CRITICAL`, `PAUSED`, `DEDUPED`, `WAITING_TIMEOUT_FREE`.

CLI — тонка обгортка над HTTP (ADR-004: CLI MUST NOT ходити в БД напряму), рівно п'ять test-команд ([OPERATIONS.md](./OPERATIONS.md) §4), щоб агенти не мали двох варіантів:

| Команда | Призначення |
|---|---|
| `prd test-submit --type <suite> --worktree <wt-id> [--pr N] [--priority P0..P4]` | `--type pr` = увесь required-набір ADR-013 (один job на контекст); `--type typecheck\|lint\|build\|routes\|secrets\|unit\|e2e` = одиничний контекст |
| `prd test-status [--job <job-id>] [--json]` | 4 слоти + активні job: проєкт, агент, PR, тип, команда, старт, тривалість, пріоритет, лог (§52) |
| `prd test-queue` | Черга з `blocked_reason`, `aging_score`, позицією |
| `prd test-cancel --job <id> --reason <text> [--force-kill]` | Скасування; `--force-kill` — підтверджене фізичне знищення дерева |
| `prd test-logs --job <id> [--follow]` | Логи (масковані) |

Retry не є окремою командою: повторний прогін = новий `prd test-submit` (новий `job_id`) або `POST /jobs/{id}/retry` для інфраструктурного повтору. Формати `text`/`json`; exit code `0` — успіх, `2` — очікувана відмова, `3` — порушення інваріанта. `--type pr` MUST NOT вважатися успіхом, поки всі контексти набору не термінальні.

## 12. Відновлення після перезапуску (§50)

1. Відкрити БД, виконати міграції, `PRAGMA wal_checkpoint(TRUNCATE)`, `integrity_check`.
2. Вибрати job у `RESERVED/STARTING/RUNNING/FINISHING` і всі слоти `BUSY_UNKNOWN`.
3. Для кожного — знайти Job Object за `job_handle`/`runhost_pid` (`runhost --list`) і `ActiveProcesses`.
4. `ActiveProcesses > 0` → дочекатися `--orphan-timeout 60` або `TerminateJobObject`, перевірити ще раз; поки не підтверджено 0 — слот `BUSY_UNKNOWN`, не `FREE`.
5. Після підтвердження 0: `FINISHING → INFRA_ERROR`, `reason_code='PRD_RESTART'`, слот → `FREE`, `infra_retry_count += 1`.
6. Якщо `infra_retry_count < 2` — у `QUEUED` з новим `fencing_token`, збереженими `priority` і `submitted_at`.
7. Перерахувати облік: `busy_verified + busy_unknown + free = 4`; порушення → `MANUAL_INTERVENTION` і заборона нових стартів.
8. Звірити `commit_sha` кожного `QUEUED` з `git rev-parse HEAD` worktree; розбіжність → `CANCELLED`, `reason_code='SHA_CHANGED'`, вимога нового submit (§15, §22).
9. Перевірити фізичне існування worktree; відсутні → job `CANCELLED`, worktree `RECOVERY_REQUIRED`.
10. Прибрати «сирітські» `RESERVED` без рядків `test_slots`; відновити відсутні рядки за `required_slots`.
11. Звільнити `test_ports` неактивних job; звірити фактичну зайнятість 4900–4999 через `Get-NetTCPConnection`.
12. Публікувати/оновити статуси лише для job з достовірним `exit_code` від runhost (`status_outbox`).
13. Зняти `bypass_lock` лише якщо сканер не бачить активних порушень; інакше лишити й повідомити власника.
14. Запустити цикл слотів; записати `recovery_report` (відновлені слоти, змінені job) і подію `RECOVERY_COMPLETED`.

## 13. Відповідність вимогам

| Вимога | Де забезпечено | Приймальний тест |
|---|---|---|
| §6 єдиний ліміт 4, спільний для всіх | §3 (константа, атомарне резервування, єдиний пул) | A61-01…A61-05 |
| §7 внутрішній паралелізм | §4 (декларація, інжекція, детекція) | A61-06, A61-07 |
| §8 єдина точка запуску + API/CLI | §1, §11 | A61-08, A61-13, A61-14 |
| §9 пріоритети, aging, без preemption і простою | §3 (формула, drain, grace 15 с) | A61-02, A61-20 |
| §10 ізоляція та звільнення ресурсів | §6, §7 | A61-10, A61-17, A61-18 |
| §11 кеш, дедуп, retry ≤ 2, без зелених для зміненого коду | §9, §8 | A61-19 |
| §12–13 провайдер не обходить ліміт | §3 (спільний пул), §11 (єдина точка) | A61-05, A61-14 |
| §47 слоти як 4-й рівень порядку блокувань | §3 (резервування в порядку ADR-012) | A61-02 |
| §48 lease/heartbeat/fencing/stale workers | §7, §8 | A61-09, A61-11 |
| §50 відновлення після перезапуску | §12 | A61-12 |
| §30–32 інтеграційні перевірки в тому ж ліміті | §3, §9, §10 | A60-06, A60-19, A61-20 |
| §61 усі 20 сценаріїв LTS | §1–§12 | A61-01…A61-20 ([TEST-PLAN.md](./TEST-PLAN.md) §4) |
