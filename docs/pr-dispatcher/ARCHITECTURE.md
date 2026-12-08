# ARCHITECTURE — інфраструктура паралельної розробки leonforge

Статус: **затверджено** (архітектурна фаза завершена, реалізація — за WORK-BREAKDOWN.md).
Версія: 1.0. Дата: 2026-12-08.
Джерело вимог: [MASTER-PLAN.md](./MASTER-PLAN.md) (v3.0, повністю замінює попередні вимоги до PR Train).
Рішення: [DECISIONS.md](./DECISIONS.md). Прогалини: [GAP-ANALYSIS.md](./GAP-ANALYSIS.md).

---

## 1. Область і принципові обмеження

Інфраструктура обслуговує **один проєкт** — leonforge (репозиторій `pampukhaleo/pampukha-web-space`), одну локальну машину власника (Windows) і декількох AI-агентів DeepSeek Harness, що працюють паралельно.

Незмінні обмеження, зафіксовані в архітектурі:

| Обмеження | Як забезпечується технічно |
|---|---|
| Усі тести — лише локально | Жодного CI executor-а поза машиною; провайдер = локальний runner (ADR-002) |
| ≤ 4 тестових воркери глобально | Єдиний слот-пул у сервісі, резервування слотів до старту процесу (§6–7) |
| Production не тестує і не збирає | Артефакт збирається локально; на хост іде лише immutable артефакт |
| Merge у main — послідовно, один власник | Dispatcher = єдиний актор запису в main (ADR-001) |
| Конфліктний PR не блокує інші | Батчі + binary splitting + повернення задачі власнику (§19–23, §31) |
| Очікування не витрачає токени | Очікування — це стан у БД + події, не активна LLM-сесія (§27) |
| Дані власника не втрачаються | Очищення worktree лише за повним набором умов безпеки (§37) |

**Не входить в область:** функціональність продукту (маркетинговий сайт), бізнес-логіка, дизайн, SEO-контент. Інфраструктура не переписує прикладний код.

---

## 2. Зафіксовані факти середовища (аудит 2026-12-08)

| Параметр | Факт |
|---|---|
| Робочий каталог продукту | `C:\it\leonforge\repo` (git, гілка `main`, remote `pampukhaleo/pampukha-web-space`) |
| Тип проєкту | Статичний SPA: Vite 5 + React 18 + TypeScript 5.5 + Tailwind, i18n (uk/en/pl), prerender (puppeteer) |
| Backend | Supabase (зовнішній, проєкт `VITE_SUPABASE_PROJECT_ID`), 2 SQL-міграції в `supabase/migrations` |
| Розгортання сьогодні | `npm run deploy` → `vite build` → `gh-pages -d dist` → GitHub Pages (legacy build, CNAME `leonforge.com`) |
| CI/CD сьогодні | **відсутній повністю** (немає GitHub Actions, Jenkins, Woodpecker, жодного pipeline) |
| Branch protection | відсутня (`main` не захищена), rulesets відсутні |
| PR-процес | відсутній: усі зміни — прямі коміти/пуші в `main`, відкритих PR немає |
| Тести | відсутні будь-які (немає vitest/jest/playwright/pytest) |
| Lint | `npx eslint .` → **16 errors, 10 warnings** (не зелений) |
| Typecheck | `npx tsc -b` → **успішно** (0 помилок) |
| Build | `npm run build` → **exit 0, 24.1 с** (vite 21.3 с + prerender 60+ маршрутів); бандл `index-*.js` 722 kB, попередження про розмір чанка |
| Worktree | 1 (основний), реєстру worktree немає |
| Інструменти на машині | Node 26.14, npm 11.21, pnpm 11.28, git 2.45, .NET SDK 10.0.101, `gh` 2.106 (авторизований, scopes: repo, read:org, gist, delete_repo) |
| Відсутні інструменти | `bun`, `go`, Supabase CLI |
| Секрети | `.env` **закомічений у публічний репозиторій** (4 ключі, з них `VITE_LOVABLE_CONNECTOR_GOOGLE_ANALYTICS_API_KEY`) — SEC-S1 |

Висновок аудиту: **інфраструктура не існує**. Це greenfield-впровадження в наявному продуктовому репозиторії, а не міграція старого PR Train. Тому фаза «зупинити старі конкуруючі механізми» (§72) зводиться до заборони прямих пушів у `main` і вимкнення ручного `npm run deploy` як основного шляху релізу.

---

## 3. Цільова топологія

```
┌───────────────────────────── Локальна машина власника (Windows) ─────────────────────────────┐
│                                                                                              │
│  Агенти DSH (N сесій)          prd  (сервіс, 1 інстанс)                   Інструменти         │
│  ┌─────────────────┐           ┌──────────────────────────────────┐      ┌───────────────┐   │
│  │ agent session   │  HTTP/CLI │ PR Dispatcher                    │      │ git           │   │
│  │  ├ worktree     │──────────▶│  ├─ Event Intake (poll/webhook)   │─────▶│ gh / GitHub   │   │
│  │  ├ branch       │           │  ├─ Readiness & State Machine     │      │ API           │   │
│  │  └ task         │           │  ├─ Batch Builder                 │      └───────────────┘   │
│  └─────────────────┘           │  ├─ Conflict Detector             │                          │
│                                │  ├─ Integration Executor          │      ┌───────────────┐   │
│  ┌─────────────────┐  HTTP/CLI │  ├─ Agent Watcher (events)        │─────▶│ SQLite (WAL)  │   │
│  │ agent session   │──────────▶│  ├─ Worktree Manager              │      │ state store   │   │
│  └─────────────────┘           │  ├─ Deployment Controller         │      └───────────────┘   │
│                                │  └─ Local Test Scheduler          │                          │
│                                │        └─ slot pool = 4           │      ┌───────────────┐   │
│                                │             ├ runhost (Job Object)│─────▶│ dotnet runhost│   │
│                                │             └ logs/artifacts      │      └───────────────┘   │
│                                └──────────────────────────────────┘                          │
│                                              │ ssh/https (артефакт, health)                    │
└──────────────────────────────────────────────┼───────────────────────────────────────────────┘
                                               ▼
                            GitHub (код, PR, статуси)   Production (leonforge.com, статика)
```

Один локальний сервіс (`prd`) з внутрішніми модулями — дозволено §4 («Допускається реалізація у вигляді одного локального сервісу з внутрішніми модулями»). Мікросервіси не створюються.

**Розподіл відповідальності:**
- GitHub — джерело істини щодо PR, комітів, гілок і статусів.
- SQLite — джерело істини щодо внутрішніх станів, черг, батчів, слотів, worktree, подій.
- `prd` — єдиний процес, що змінює похідні стани (main, labels, deployment).

---

## 4. ADR (Architectural Decision Records)

Повні тексти та альтернативи: [DECISIONS.md](./DECISIONS.md). Зведення:

| ID | Рішення | Обґрунтування |
|---|---|---|
| ADR-001 | **Custom Integration Queue** (не Native Merge Queue) | Потрібні вікно батчингу 60–300 с, до 10 PR, службовий integration PR, локальні required checks, збереження ancestry (§20–22). Native Merge Queue цього не дає. Дві системи одночасно заборонені — тому native не вмикаємо взагалі. |
| ADR-002 | **CI-провайдер = Local Runner Provider** (власний, перший адаптер) | У проєкті немає жодного CI. Jenkins/Woodpecker/Actions не встановлюємо (§12: не переносити без необхідності; §13: executors мають бути локальними). Статуси публікуються через GitHub Commit Statuses. |
| ADR-003 | **Node.js 26 + TypeScript**, один сервіс, HTTP на `127.0.0.1` + CLI | Node присутній і є стеком проєкту; TS дає типи для станів/контрактів; один рантайм для сервісу й тестових runner-ів. |
| ADR-004 | **SQLite (WAL)** як State Store | §49 прямо дозволяє SQLite для однієї машини; транзакції + один writer-процес. |
| ADR-005 | **Windows Job Objects** через хелпер `runhost` (.NET 10) | §8/§48 вимагають контролю дерева процесів; `taskkill /T` не є надійною гарантією звільнення слотів. .NET SDK 10 є на машині. |
| ADR-006 | **Статуси GitHub через owner PAT**, міграція на GitHub App — W6 | GitHub App потребує ручних дій власника в UI; v1 не блокується. §56 допускає App «якщо це можливо». |
| ADR-007 | **Worktree у `C:\it\leonforge\worktrees\wt-<agent>-<task>-<short-ts>`** (плоский layout) | §34: централізований керований каталог, унікальні імена, поза випадковими папками. Плоский layout обрано проти вкладених підкаталогів через бюджет Windows MAX_PATH і простіше очищення. |
| ADR-008 | **Інфраструктурний код — окремий каталог `C:\it\leonforge\infra\pr-dispatcher`** | Портативний пакет (§59); продуктовий репозиторій не перетворюється на монорепо інфраструктури. Документи — у продуктовому репо (їх читають агенти у worktree). |
| ADR-009 | **Shadow mode 2 тижні / 20 батчів** до активації auto_merge | §72 safe rollout: спочатку рішення без запису, порівняння з фактом. |
| ADR-010 | **Відновлення агента = `dsh headless` one-shot + запис Session ID** | §27: не вигадувати API. DSH дає `dsh headless "<task>"` і `--resume <session>`; використовуємо лише це. |
| ADR-011 | **Гілки: `agent/<agent-id>/<task-id>`, інтеграція: `integration/train-<YYYYMMDD>-<NNN>`** | Ізоляція (§25), трасованість (§21). |
| ADR-012 | **Черговість блокувань**: repo+branch → batch → worktree → slots → deployment | §47: єдиний порядок проти deadlock. |
| ADR-013 | **Обов'язкові перевірки v1**: `typecheck`, `lint`, `build`, `routes`, `secrets` | Наявні й локальні; `lint` спершу треба зробити зеленим (W0-02). Unit/e2e додаються в W2. |
| ADR-014 | **`prd` працює як Windows-служба через Task Scheduler** (не як служба Windows) | Простіше, без прав адміністратора, відновлення після перезавантаження (§50). |
| ADR-015 | **v1: 0 approvals + обов'язковий self-review checklist; після App (W6) — 1 approval від бота; high-risk шляхи — завжди людина** | §15 вимагає review, але власник не може апрувити власний PR. |

---

## 5. Компоненти та їх контракти

Сервіс `prd` (єдиний процес, порт `127.0.0.1:4780`), модулі в `infra/pr-dispatcher/src/`:

| Модуль | Відповідальність | Ключові операції |
|---|---|---|
| `config` | Єдина конфігурація, валідація, жорсткі інваріанти | `load()`, `assertInvariants()` |
| `store` | SQLite-схема, транзакції, міграції, журнал переходів | `tx()`, `appendEvent()` |
| `github` | REST-клієнт, rate limit, backoff+jitter, ідемпотентність | `getPR()`, `listPRs()`, `createStatus()`, `label()` |
| `dispatcher` | Стани PR, readiness, черга, FIFO+пріоритет+aging | `reconcile()`, `enqueue()`, `stateOf()` |
| `batcher` | Вікно накопичення, розмір батчу, фіксація складу | `tick()`, `seal()` |
| `conflict` | MERGE/BATCH/INTEGRATION/DEPENDENCY/POLICY/CI-INFRA | `classify(pr, batch)` |
| `integrator` | Integration branch/worktree, послідовне застосування, службовий PR, merge у main | `buildBatch()`, `integrate()`, `verifyMain()` |
| `scheduler` | Пул 4 слотів, черга завдань, пріоритети, dedup-кеш | `submit()`, `cancel()`, `slots()` |
| `runner` | Запуск процесу через `runhost`, heartbeat, lease, fencing, timeout, логи | `start()`, `kill()`, `reap()` |
| `worktree` | Реєстр, створення, перевикористання, TTL, безпечне видалення, відновлення | `create()`, `cleanup()`, `restore()`, `pin()` |
| `watcher` | Події для агентів, доставка, дедуп, ескалація | `emit()`, `deliver()` |
| `deploy` | Релізи, артефакти, послідовний deploy, rollback, health | `release()`, `deploy()`, `rollback()` |
| `api` | HTTP API + CLI-команди (§55) | `GET /status`, `POST /jobs`, … |
| `metrics` | Метрики ефективності §54 з фактичних подій | `snapshot()` |

**Інваріанти, які перевіряються в коді, а не в документації:**
1. `sum(reserved_slots of running jobs) ≤ 4` — порушення = відмова старту + інцидент.
2. Один merge у `main` одночасно (`max_concurrent_merges_per_branch = 1`) — файловий lock + fencing token.
3. Один deployment одночасно на environment `production`.
4. Слот звільняється лише після підтвердженого завершення дерева процесів (Job Object), а не за фактом timeout.
5. Результат перевірки валідний лише для точного `(sha, tree_sha, config_hash, deps_lock hash, env_hash)`.

---

## 6. Схема стану (SQLite, основне)

`repositories`, `pull_requests`, `pr_transitions`, `sessions`, `tasks`, `test_jobs`, `job_transitions`, `test_slots`, `results_cache`, `worktrees`, `batches`, `batch_members`, `labels_state`, `events`, `processed_events`, `intents`, `locks`, `releases`, `deployments`, `incidents`, `metric_samples`, `service_starts`.

`intents` — write-ahead журнал необоротних зовнішніх операцій (merge, deploy, slot reserve, worktree create). Кожен намір пишеться в тій самій транзакції, що й дозвіл на побічний ефект, має `idempotency_key` (унікальний), `fencing_token` і стан `PENDING → APPLIED | ABORTED | UNKNOWN`; відновлення після збою спирається саме на нього, а не на повторне виконання дії ([RECOVERY.md](./RECOVERY.md) §2).

Кожна таблиця-сутність має `id`, `created_at`, `updated_at`, `version` (optimistic locking). Переходи станів пишуться в `pr_transitions` з `reason_code`, `head_sha`, `base_sha`, `agent_id`, `batch_id` (§16). Події — в `events` з `event_id` (UUID) для ідемпотентності (§17).

---

## 7. Межа довіри та повноваження

| Актор | Права |
|---|---|
| Developer agent | push у власну гілку `agent/*`, створення/оновлення PR, коментарі. **Немає** прав на main, deploy, CI-конфіг, production-секрети |
| `prd` (диспетчер) | merge у main, labels, статуси, створення integration-гілок/PR, запуск deploy |
| Local Test Scheduler | запуск процесів у worktree агента, читання коду. Не має мережевих/прод-секретів |
| Deployment Controller | запис артефакту в production (gh-pages / хост), читання prod-конфігу |
| Owner | адміністративні винятки лише в аварійному режимі з журналюванням |

v1 використовує owner PAT для `prd`, тому поділ повноважень **декларативний** і забезпечується політикою + перевірками, а не GitHub-правами. Це відомий борг ADR-006/W6 (GitHub App).

---

## 8. Ризики та їх зняття

| Ризик | Вплив | Зняття |
|---|---|---|
| `prd` вбиває чужі процеси | втрата роботи | лише PID з власного Job Object; перевірка командного рядка й worktree перед kill (§8) |
| Стале звільнення слотів | перевантаження машини | lease + fencing + фізична перевірка процесів (§48) |
| Хибний MERGED без реальної інтеграції | втрата змін | перевірка `git merge-base --is-ancestor` для кожного PR-HEAD перед закриттям (§22) |
| gh-pages deploy ламає сайт | простої | реліз-артефакт + smoke checks + rollback на попередній артефакт (§44–46) |
| Supabase-міграції в прод | втрата даних | адресний lock `db-migrations`, ручне підтвердження для необоротних |
| Довірений код з PR | компрометація машини | PR не запускає довільні команди; команди перевірок — лише з allowlist конфігу (§57) |

---

## 9. Критерії завершення архітектурної фази

- [x] Аудит середовища і репозиторію виконано (GAP-ANALYSIS.md).
- [x] Рішення зафіксовані (DECISIONS.md, ADR-001…014).
- [x] Модулі, контракти, інваріанти визначені.
- [x] План робіт із залежностями та прийманням (WORK-BREAKDOWN.md).
- [x] AGENTS.md та інструкції агентів актуалізовані.
- [ ] Реалізація — за WORK-BREAKDOWN.md (хвилі 0–6).
