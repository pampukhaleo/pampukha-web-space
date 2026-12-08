# IMPLEMENTATION-STATUS — живий статус впровадження

Оновлюється після кожної задачі/хвилі. Джерело правди для питання «що вже працює».
Останнє оновлення: **2026-12-08** · Хвиля: **W0 — Baseline & guardrails (завершена)** · Загальний прогрес: **1 / 7 хвиль**

Правило: тут пишеться лише те, що **перевірено**. Неперевірене — у розділі «В роботі» або «Не почато».
Заборона з MASTER-PLAN §74: не відзначати нереалізоване як завершене.

---

## 1. Загальний стан

| Показник | Значення |
|---|---|
| Хвилі завершено | 1 / 7 (W0) |
| Задач завершено | 10 / 58 |
| Критеріїв Definition of Done (§73) виконано | 0 / 27 |
| Працюючих компонентів інфраструктури | 0 / 5 (LTS, Dispatcher, Watcher, Worktree Mgr, Deploy Ctl) — W0 дав фундамент, не компонент |
| Приймальних сценаріїв пройдено | 0 / 63 |
| Baseline: typecheck | ✅ зелений |
| Baseline: lint | ✅ **0 errors, 0 warnings** (`--max-warnings=0`) |
| Baseline: тести | ✅ **28 тестів** (3 файли) + 16 тестів у infra |
| Baseline: build | ✅ exit 0, 24.1 с (2026-12-08) |
| Baseline: секрети | ✅ `.env` не в git, `prd/secrets` перевіряє 201 файл |
| Залежності | ⚠️ 20 вразливостей (prod-шлях 7), було 38 (18) |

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

### W0 — Baseline & guardrails (10/10) ✅
| ID | Задача | Стан | Доказ |
|---|---|---|---|
| W0-01 | Секрети поза git + `.env.example` | ✅ | `git ls-files` без `.env`; ротація **не потрібна** (див. нижче) |
| W0-02 | Зелений lint | ✅ | `npm run lint` → 0 errors, 0 warnings |
| W0-03 | Vitest + перші тести | ✅ | `npm test` → 28/28 (3 файли) |
| W0-04 | Один lock-файл | ✅ | `bun.lockb` видалено; лишився `package-lock.json` |
| W0-05 | 8 лейблів + PR-шаблон | ✅ | `gh label list` (виконано 2026-12-08) |
| W0-06 | AGENTS.md + docs закомічені | ✅ | коміт у `main` |
| W0-07 | Скрипт `prd/secrets` | ✅ | `npm run check:secrets` → 201 файл, 0 проблем |
| W0-08 | Baseline ресурсів машини | ✅ | 16 логічних ядер, 31.8 GB RAM, 464.7 GB диск / 38.5 GB вільно |
| W0-09 | Структура infra-проєкту | ✅ | `typecheck` 0, `npm test` 16/16, `node src/main.ts --version` працює |
| W0-10 | Безпека залежностей | ⚠️ частково | 38→20 (prod 18→7); решта потребує мажорних апгрейдів → W2-08 |

**Ключова знахідка W0-01:** `VITE_LOVABLE_CONNECTOR_GOOGLE_ANALYTICS_API_KEY` — це **GA4 Measurement ID** (`G-XXXXXXXXXX`, 12 символів), а не API-ключ. Він публічний за задумом (є в HTML кожної сторінки), тому **ротація не потрібна**; проблема була в оманливій назві змінної. Supabase-ключ у `client.ts` — `anon` (role=anon), теж публічний. Реальних секретів у git не було.

### W1 — Local Test Scheduler (0/12) · W2 — Worktree Manager (0/7) · W3 — Dispatcher (0/13) · W4 — Watcher (0/5) · W5 — Deploy (0/8) · W6 — Hardening (0/9)
Деталі задач — у [WORK-BREAKDOWN.md](./WORK-BREAKDOWN.md). Усі — ⬜ не почато.

---

## 4. Рішення, що чекають власника

| ID | Питання | Блокує | Стан |
|---|---|---|---|
| ~~OQ-1~~ | Ротація ключа Lovable/GA — **закрито**: це GA4 Measurement ID, не секрет; потрібне лише перейменування змінної | W0-01, SEC-S1 | ✅ не потрібна |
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
| ~~DEBT-3~~ | `.env` у git — **закрито** W0-01 (файл поза git, `.env.example` доданий) | низька | ✅ |
| ~~DEBT-4~~ | Немає тестів — **закрито** W0-03 (28 + 16 тестів) | низька | ✅ |
| DEBT-5 | Деплой з робочої копії, без артефакту | середня | W5-01…W5-03 |
| ~~DEBT-6~~ | Два lock-файли — **закрито** W0-04 | низька | ✅ |
| DEBT-10 | 20 вразливостей лишилось: 2 critical (vitest/tinypool, dev-only), 3 high (vite, zod — прямі; react-router — транзитивний). Усі потребують мажорних апгрейдів | середня | W2-08 (vite 6/7, zod 4, react-router 7) з регресійним прогоном |
| DEBT-11 | Імʼя змінної `VITE_..._GOOGLE_ANALYTICS_API_KEY` вводить в оману (це Measurement ID) | низька | W2-08 разом з апгрейдами; перейменувати в `VITE_GA_MEASUREMENT_ID` |
| DEBT-12 | Supabase URL і anon-ключ захардкожені в `src/integrations/supabase/client.ts`, тоді як `.env` містить ті самі значення — джерело правди неоднозначне | середня | W2-08: перейти на `import.meta.env` з перевіркою на старті |
| DEBT-7 | `vite build` залежить від puppeteer-пререндеру 60+ маршрутів: зараз 24 с, але чутливий до мережі/шрифтів і холодного старту | середня | W1-07 (timeout 25 хв, тип job `build`, `resource_class=heavy`) |
| DEBT-8 | Немає health endpoint у продукту | низька | W5-04 (зовнішні smoke-перевірки замість health) |
| DEBT-9 | 95 відкритих Dependabot-алертів (1 critical, 47 high) | висока | W0-10 |

---

## 6. Журнал оновлень

| Дата | Що змінилося |
|---|---|
| 2026-12-08 | Аудит середовища; створено архітектуру, ADR, план робіт, правила, протокол, машину станів, AGENTS.md, конфіг; створено 8 лейблів і PR-шаблон |
| 2026-12-08 | Повний комплект документів §59 (18 файлів) створено й звірено між собою; уніфіковано CLI (`test-submit`, `test-status`, `test-queue`, `test-cancel`, `test-logs`) |
| 2026-12-08 | **W0 завершено (10/10):** lint 0/0, 28 тестів, `.env` поза git, `prd/secrets`, один lock-файл, каркас `infra/pr-dispatcher` (16 тестів), залежності 38→20. Baseline машини: 16 ядер / 31.8 GB RAM / 38.5 GB вільно |

---

## 7. Як оновлювати цей документ

1. Після завершення задачі: змінити ⬜ → ✅ у відповідній хвилі, додати доказ (команда + результат), оновити «Загальний стан».
2. Після хвилі: перевірити ворота хвилі, оновити «Хвилі завершено», записати в журнал.
3. Після нового ADR: додати рядок у `DECISIONS.md` (не редагувати старі) і позначити вплив тут.
4. Якщо задача виявилася більшою — розбити й додати нові ID, не роздувати наявні.
5. Раз на тиждень: перевірити, що документи не суперечать фактичному коду (див. AGENTS.md §8).
