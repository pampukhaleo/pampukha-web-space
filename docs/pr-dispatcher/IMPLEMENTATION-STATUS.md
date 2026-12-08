# IMPLEMENTATION-STATUS — живий статус впровадження

Оновлюється після кожної задачі/хвилі. Джерело правди для питання «що вже працює».
Останнє оновлення: **2026-12-08** · Хвиля: **W0 — Baseline & guardrails** · Загальний прогрес: **0 / 7 хвиль**

Правило: тут пишеться лише те, що **перевірено**. Неперевірене — у розділі «В роботі» або «Не почато».
Заборона з MASTER-PLAN §74: не відзначати нереалізоване як завершене.

---

## 1. Загальний стан

| Показник | Значення |
|---|---|
| Хвилі завершено | 0 / 7 |
| Задач завершено | 0 / 58 |
| Критеріїв Definition of Done (§73) виконано | 0 / 27 |
| Працюючих компонентів інфраструктури | 0 / 5 (LTS, Dispatcher, Watcher, Worktree Mgr, Deploy Ctl) |
| Приймальних сценаріїв пройдено | 0 / 63 |
| Baseline: typecheck | ✅ зелений |
| Baseline: lint | ❌ 16 errors |
| Baseline: тести | ❌ відсутні |
| Baseline: build | ✅ exit 0, 24.1 с (2026-12-08) |

---

## 2. Документи

| Документ | Стан | Хвиля |
|---|---|---|
| [MASTER-PLAN.md](./MASTER-PLAN.md) | ✅ канонічна копія ТЗ | W0 |
| [GAP-ANALYSIS.md](./GAP-ANALYSIS.md) | ✅ аудит і прогалини | W0 |
| [ARCHITECTURE.md](./ARCHITECTURE.md) | ✅ топологія, модулі, інваріанти | W0 |
| [DECISIONS.md](./DECISIONS.md) | ✅ ADR-001…014 | W0 |
| [WORK-BREAKDOWN.md](./WORK-BREAKDOWN.md) | ✅ 57 задач, 7 хвиль, ворота | W0 |
| [DISPATCHER-RULES.md](./DISPATCHER-RULES.md) | ✅ правила диспетчера | W0 |
| [AGENT-PROTOCOL.md](./AGENT-PROTOCOL.md) | ✅ протокол агентів і подій | W0 |
| [STATE-MACHINE.md](./STATE-MACHINE.md) | ✅ стани й переходи | W0 |
| [LOCAL-TEST-SCHEDULER.md](./LOCAL-TEST-SCHEDULER.md) | ✅ нормативна специфікація | W1 |
| [TEST-PLAN.md](./TEST-PLAN.md) | ✅ 83/83 приймальних сценаріїв | W1 |
| [CI-PROVIDERS.md](./CI-PROVIDERS.md) | ✅ інтерфейс + Local Runner | W1 |
| [DEPLOYMENT.md](./DEPLOYMENT.md) | ✅ артефакти, gh-pages, rollback | W5 |
| [CONFLICT-RESOLUTION.md](./CONFLICT-RESOLUTION.md) | ✅ таксономія, splitting, приклади | W3 |
| [RECOVERY.md](./RECOVERY.md) | ✅ 6 точок збою, runbook | W6 |
| [WORKTREE-LIFECYCLE.md](./WORKTREE-LIFECYCLE.md) | ✅ реєстр, TTL, предикат видалення | W2 |
| [DISK-MANAGEMENT.md](./DISK-MANAGEMENT.md) | ✅ пороги 30/15 GB, retention | W2 |
| [SECURITY.md](./SECURITY.md) | ✅ модель загроз, SEC-S1, App-план | W1 |
| [OPERATIONS.md](./OPERATIONS.md) | ✅ 25 команд, плейбуки, звіт | W6 |
| `../AGENTS.md` | ✅ робочі інструкції агентів | W0 |
| `../pr-dispatcher.toml` | ✅ проєктна конфігурація | W0 |

Легенда: ✅ створено й узгоджено · 📝 створюється · ⬜ не почато · 🔁 потребує оновлення після зміни коду.

---

## 3. Дошки задач

### W0 — Baseline & guardrails (0/10)
| ID | Задача | Стан | Доказ |
|---|---|---|---|
| W0-01 | Секрети поза git + ротація ключа | ⬜ | `git ls-files` без `.env` |
| W0-02 | Зелений lint (16 errors) | ⬜ | `npx eslint . --max-warnings=0` → 0 |
| W0-03 | Vitest + перші smoke-тести | ⬜ | `npx vitest run` зелений |
| W0-04 | Один lock-файл | ⬜ | `npm ci` з нуля |
| W0-05 | 8 лейблів + PR-шаблон | ✅ | `gh label list` (виконано 2026-12-08) |
| W0-06 | AGENTS.md + docs закомічені | ✅ | коміт у `main` |
| W0-07 | Скрипт `prd/secrets` | ⬜ | скрипт + тест |
| W0-08 | Baseline ресурсів машини | ⬜ | таблиця в DISK-MANAGEMENT.md |
| W0-09 | Структура infra-проєкту | ⬜ | `npm run build` у infra |
| W0-10 | Безпека залежностей (95 алертів) | ⬜ | `npm audit --omit=dev` без critical/high у рантаймі |

### W1 — Local Test Scheduler (0/12) · W2 — Worktree Manager (0/7) · W3 — Dispatcher (0/13) · W4 — Watcher (0/5) · W5 — Deploy (0/8) · W6 — Hardening (0/9)
Деталі задач — у [WORK-BREAKDOWN.md](./WORK-BREAKDOWN.md). Усі — ⬜ не почато.

---

## 4. Рішення, що чекають власника

| ID | Питання | Блокує | Стан |
|---|---|---|---|
| OQ-1 | Ротація `VITE_LOVABLE_CONNECTOR_GOOGLE_ANALYTICS_API_KEY` | W0-01, SEC-S1 | ⬜ чекає |
| OQ-2 | Створення GitHub App `leonforge-dispatcher` | W6-01 | ⬜ чекає |
| OQ-3 | Момент увімкнення branch protection | W6-02 | ⬜ чекає |
| OQ-4 | GitHub Pages як production (чи VPS/CDN) | W5-03 | ⬜ чекає |
| OQ-5 | Політика review для solo-власника | W3-04 | ⬜ чекає |

---

## 5. Відомі відхилення й технічний борг

| ID | Відхилення | Ризик | План |
|---|---|---|---|
| DEBT-1 | `main` не захищена; прямі пуші можливі | висока | W1-08 → W6-02 |
| DEBT-2 | Один owner PAT замість GitHub App | середня | W6-01 (ADR-006) |
| DEBT-3 | `.env` у git (SEC-S1) | висока | W0-01 |
| DEBT-4 | Немає тестів → планувальнику немає що планувати | висока | W0-03 |
| DEBT-5 | Деплой з робочої копії, без артефакту | середня | W5-01…W5-03 |
| DEBT-6 | `bun.lockb` + `package-lock.json` | низька | W0-04 |
| DEBT-7 | `vite build` залежить від puppeteer-пререндеру 60+ маршрутів: зараз 24 с, але чутливий до мережі/шрифтів і холодного старту | середня | W1-07 (timeout 25 хв, тип job `build`, `resource_class=heavy`) |
| DEBT-8 | Немає health endpoint у продукту | низька | W5-04 (зовнішні smoke-перевірки замість health) |
| DEBT-9 | 95 відкритих Dependabot-алертів (1 critical, 47 high) | висока | W0-10 |

---

## 6. Журнал оновлень

| Дата | Що змінилося |
|---|---|
| 2026-12-08 | Аудит середовища; створено архітектуру, ADR, план робіт, правила, протокол, машину станів, AGENTS.md, конфіг; створено 8 лейблів і PR-шаблон |
| 2026-12-08 | Повний комплект документів §59 (18 файлів) створено й звірено між собою; уніфіковано CLI (`test-submit`, `test-status`, `test-queue`, `test-cancel`, `test-logs`) |

---

## 7. Як оновлювати цей документ

1. Після завершення задачі: змінити ⬜ → ✅ у відповідній хвилі, додати доказ (команда + результат), оновити «Загальний стан».
2. Після хвилі: перевірити ворота хвилі, оновити «Хвилі завершено», записати в журнал.
3. Після нового ADR: додати рядок у `DECISIONS.md` (не редагувати старі) і позначити вплив тут.
4. Якщо задача виявилася більшою — розбити й додати нові ID, не роздувати наявні.
5. Раз на тиждень: перевірити, що документи не суперечать фактичному коду (див. AGENTS.md §8).
