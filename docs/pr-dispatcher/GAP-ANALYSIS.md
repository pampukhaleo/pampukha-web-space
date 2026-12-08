# GAP-ANALYSIS — що зроблено і що ні (станом на 2026-12-08)

Аудит виконано на машині власника: `C:\it\leonforge\repo` (продукт), `C:\it\leonforge` (робочий корінь).
Метод: перевірка файлової системи, git-стану, GitHub API (`gh`), фактичний запуск перевірок.

Легенда: **DONE** — відповідає вимозі · **PARTIAL** — частково/з відхиленнями · **MISSING** — відсутнє · **N/A** — не застосовно до проєкту.

---

## 1. Підсумок (scorecard)

| Блок MASTER-PLAN | Стан | Коментар |
|---|---|---|
| §1–5 Мета, вимоги, аудит, архітектура, розміщення | **DONE (док.)** | Архітектуру й аудит зафіксовано цим пакетом документів |
| §6–11 Local Test Scheduler (4 слоти, черга, ізоляція, кеш) | **MISSING** | Жодного рядка коду; жодного тесту в проєкті |
| §12–13 CI/CD провайдери й локальні executors | **MISSING** | CI/CD відсутній повністю |
| §14–23 PR Dispatcher (черга, батчинг, конфлікти, інтеграція) | **MISSING** | PR-процес відсутній: усе пушем у `main` |
| §24 GitHub Labels (8 службових) | **PARTIAL** | 8 лейблів створено 2026-12-08 (`gh label list`); синхронізація станів реалізується в W3-03 |
| §25–29 Agent Protocol, Watcher, події | **MISSING (runtime)** | Протокол описано; виконання немає |
| §30–32 Інтеграційне тестування, ізоляція падінь, швидкість | **MISSING** | Тестів немає взагалі |
| §33–41 Worktree Lifecycle Manager | **MISSING** | 1 worktree (основний), реєстру немає |
| §42–46 Deployment Controller | **PARTIAL** | Є ручний `npm run deploy` → gh-pages; контролера, релізів, rollback немає |
| §47–50 Блокування, stale workers, State Store, recovery | **MISSING** | Немає стану, немає блокувань |
| §51–55 Моніторинг, метрики, керуючі команди | **MISSING** | Немає CLI/API |
| §56–57 Безпека й розподіл повноважень | **MISSING + порушення** | `.env` закомічений у публічний репо; `main` не захищена |
| §58 Єдина конфігурація | **PARTIAL** | Файл створено цим пакетом; валідації немає |
| §59 Документація (17 документів) | **DONE (док.)** | 18 документів + `AGENTS.md` створено й звірено; актуалізація — разом із кодом |
| §60–64 Приймальні тести | **NOT RUN** | Немає що тестувати |
| §65–72 Roadmap і safe rollout | **PLANNED** | `WORK-BREAKDOWN.md`, ADR-009 |
| §73 Definition of Done (27 критеріїв) | **0 / 27** | Жоден критерій приймання не виконано |

**Висновок.** Інфраструктура не існує. Продуктовий репозиторій живий і збирається, але працює за схемою «один розробник → прямий коміт у main → ручний deploy». Це прямий конфлікт із вимогами §14 (єдиний власник інтеграції), §26 (життєвий цикл агента), §47 (блокування).

---

## 2. Детально за розділами MASTER-PLAN

### §3 Попередній аудит — DONE (цим пакетом)
Вивчено: структуру репозиторію, відсутність AGENTS.md, відсутність PR Train, відсутність merge-механізмів, відсутність відкритих PR, активні гілки (`main`, `origin/gh-pages`), worktree (1), branch protection (немає), rulesets (немає), required checks (немає), Jenkins/Woodpecker/Actions (немає), способи запуску локальних тестів (немає), тестові фреймворки (немає), процеси складання (`vite build`), deployment pipeline (ручний gh-pages), міграції БД (Supabase, 2 файли), health checks (немає), rollback (немає), механізми сесій DSH (`dsh headless`, `--resume`), CPU/RAM/диск (не вимірювалось — задача W0-08).

Виявлені конкуруючі механізми: **відсутні** (немає що мігрувати). Наявний небезпечний еквівалент — прямий push у `main` і ручний deploy, які треба замінити, а не співіснувати з ними.

### §6–11 Local Test Scheduler — MISSING
- Немає пулу слотів, черги, пріоритетів, aging, резервування N слотів.
- Немає ізоляції оточень (temp dirs, порти, тестові БД).
- Немає контролю дерева процесів (Job Objects), heartbeat, lease, fencing.
- Немає кешу результатів за `(sha, tree, config, deps, env)`.
- Немає виявлення обходу планувальника.
- **Блокер:** у проєкті немає жодної тестової команди, крім `tsc`/`eslint`/`build`. Спершу W0-03 (Vitest) і W0-02 (зелений lint), інакше планувальнику нічого планувати.

### §12–13 CI/CD — MISSING
- GitHub Actions: 0 workflows. Jenkins: немає. Woodpecker: немає. Self-hosted runner: немає.
- Тому §12 «насамперед використовувати вже налаштовану CI/CD» не застосовується — впроваджуємо Local Runner Provider (ADR-002).

### §14–23 PR Dispatcher — MISSING
- Немає черги, батчингу, виявлення конфліктів, integration-гілок, службових PR.
- Немає State Store і переходів станів (§16).
- Немає обробки подій GitHub (§17) — webhooks не налаштовані, polling відсутній.
- **Порушення зараз:** будь-який актор може пушити в `main` (branch protection відсутня).

### §24 Labels — MISSING
Створюються цим пакетом: `train-ready`, `train-queued`, `train-testing`, `train-conflict`, `train-fix-required`, `train-blocked`, `train-priority`, `train-internal`.

### §25–29 Agent Protocol — MISSING (runtime)
- Немає реєстру задач/власників/гілок/PR (§25).
- Немає життєвого циклу агента в інструкціях — створюється `AGENTS.md` цим пакетом (§26).
- Немає Watcher-а, немає структурованих подій (§27–28).
- Немає протоколу виправлення конфліктів (§29) — описано, не реалізовано.

### §30–32 Інтеграційне тестування — MISSING
Немає тестів, немає integration-перевірок, немає binary splitting, немає дедуплікації.

### §33–41 Worktree Lifecycle — MISSING
- 1 worktree, реєстру немає, TTL/очищення/відновлення відсутні.
- Ризик: агенти зараз працювали б у спільному `repo` з перемиканням гілок — пряме порушення §25.

### §42–46 Deployment — PARTIAL
- Наявне: `npm run deploy` = `vite build` → `gh-pages -d dist`; Pages (legacy build) → `leonforge.com`, статус `built`.
- Відсутнє: реєстр релізів, артефакти з checksum/метаданими, deployment lock, послідовність, health checks, rollback, фіксація фактично розгорнутого SHA.
- Порушення: складання й публікація виконуються однією ручною командою з робочої копії; немає перевірки, що розгортається саме протестований артефакт.

### §47–50 Concurrency & Recovery — MISSING
Немає блокувань, lease/heartbeat/fencing, персистентного стану, recovery після перезапуску (бо немає чого відновлювати).

### §51–55 Monitoring & Operations — MISSING
Немає `status`, `queue`, `flush-queue`, `test-*`, `worktree-*`, `deployment-*`.

### §56–57 Security — MISSING + активне порушення
- **SEC-S1:** `.env` відслідковується git-ом у **публічному** репозиторії (підтверджено `git ls-files`). Містить `VITE_LOVABLE_CONNECTOR_GOOGLE_ANALYTICS_API_KEY`, `VITE_SUPABASE_PROJECT_ID`, `VITE_SUPABASE_PUBLISHABLE_KEY`, `VITE_SUPABASE_URL`.
- Немає розділення повноважень (один PAT на все).
- Немає ізоляції тестових процесів від прод-секретів.
- Немає захисту `main` (branch protection 404), немає rulesets.

### §58 Конфігурація — PARTIAL
Файл `repo/pr-dispatcher.toml` створено (значення §58). Валідація інваріантів (`max_concurrent_test_workers ≤ 4`, `allow_remote_tests = false`, …) — W1-01.

### §59 Документація — PARTIAL
Створено: `MASTER-PLAN.md`, `ARCHITECTURE.md`, `DECISIONS.md`, `GAP-ANALYSIS.md`, `WORK-BREAKDOWN.md`, `IMPLEMENTATION-STATUS.md`, `DISPATCHER-RULES.md`, `AGENT-PROTOCOL.md`, `STATE-MACHINE.md` + `AGENTS.md`.
Створюються в цій хвилі: `LOCAL-TEST-SCHEDULER.md`, `CI-PROVIDERS.md`, `CONFLICT-RESOLUTION.md`, `WORKTREE-LIFECYCLE.md`, `DISK-MANAGEMENT.md`, `DEPLOYMENT.md`, `SECURITY.md`, `RECOVERY.md`, `OPERATIONS.md`, `TEST-PLAN.md`.

### §60–64 Приймальні тести — NOT RUN
Жоден із 60+ сценаріїв не виконувався. План: `TEST-PLAN.md`, виконання — W6.

### §65–72 Roadmap / Safe rollout — PLANNED
Див. `WORK-BREAKDOWN.md` (хвилі 0–6) і ADR-009 (shadow mode).

### §73 Definition of Done — 0 / 27
Найближчі до виконання після W0–W1: «усі керовані тести локально», «≤ 4 воркери», «агенти в ізольованих каталогах», «вісім лейблів».

---

## 3. Продуктові знахідки (впливають на інфраструктуру)

| ID | Знахідка | Вплив | Дія |
|---|---|---|---|
| PROD-1 | Lint червоний: 16 errors (`src/lib/logger.ts` — 6×`no-explicit-any`, `src/lib/analytics.ts` — `no-unused-expressions`/`prefer-spread`/`prefer-rest-params`, `tailwind.config.ts` — 2×`no-require-imports`, інші) | `prd/lint` не може бути required | W0-02: виправити без зміни поведінки |
| PROD-2 | 0 тестів | немає що планувати Scheduler-у | W0-03: Vitest + smoke-тести на критичні модулі |
| PROD-3 | Немає `.env.example`; `.env` у git | витік секретів, неможливо відтворити build | W0-01 + SEC-S1 |
| PROD-4 | `bun.lockb` + `package-lock.json` одночасно | неоднозначні залежності → різні результати збірок | W0-04: залишити один lock-файл |
| PROD-5 | `dist/` у робочій копії (gitignored), деплой з робочої копії | неможливо довести, що розгорнуто протестований артефакт | W5: deploy лише з артефакту |
| PROD-6 | `main` не захищена, немає PR-процесу | будь-який агент може зламати прод-гілку | W0-06 → branch protection після W1-08 |
| PROD-7 | Prerender через puppeteer у `vite build` | Зараз 24 с, але чутливий до холодного старту/мережі; потребує власного таймауту й слота | W1: timeout 25 хв, тип job `build`, `resource_class=heavy` |
| PROD-8 | Supabase CLI не встановлено, міграції не автоматизовані | неможливо перевірити міграції локально | W5: `supabase start` + validate у контейнері або локальній БД |
| PROD-9 | Dependabot: **95 відкритих уразливостей** (1 critical, 47 high, 41 medium, 6 low). Критична — `cross-spawn` (command injection на Windows, transitive). У рантайм-бандл потрапляють зокрема `react-router-dom` / `@remix-run/router` (XSS via open redirects), `postcss`, `lodash`, `minimatch` | ланцюг постачання; частина — build-time, частина — у клієнтському бандлі | W0-10: тріаж `npm audit`, пріоритет рантайм-пакетів, оновлення, додати `prd/audit` як необов'язкову перевірку |

---

## 4. Що зроблено цим пакетом (фактичний перелік)

1. Аудит і цей звіт про прогалини.
2. Архітектура (топологія, модулі, інваріанти) і 14 ADR.
3. План робіт: 7 хвиль, 48 задач з ідентифікаторами, залежностями й критеріями приймання.
4. `AGENTS.md` — робочі інструкції агентів, які вони реально завантажують (§59: «недостатньо створити документи, які агенти не завантажують»).
5. Правила диспетчера, протокол агента, машина станів, конфігурація проєкту.
6. 8 службових лейблів і PR-шаблон у GitHub.
7. Решта документів §59.

## 5. Що НЕ зроблено (і не заявляється як зроблене)

- Немає жодного працюючого компонента інфраструктури (LTS, Dispatcher, Watcher, Worktree Manager, Deployment Controller).
- Немає жодного приймального тесту.
- Branch protection ще не увімкнена (свідомо: спершу мають існувати статуси, які вона вимагає).
- Секрети не виведені з git (потрібна ротація ключа власником).
- `main` досі без CI-перевірок.

Це відповідає §74: «Не відзначати нереалізовані або неперевірені функції як завершені».
