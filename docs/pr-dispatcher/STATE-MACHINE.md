# STATE-MACHINE — стани, переходи, побічні ефекти

Джерело: MASTER-PLAN §16, §35, §44, §48. Реалізація: `infra/pr-dispatcher/src/store` (єдине місце, де змінюється стан).

Кожен перехід — атомарна транзакція в SQLite + запис у `pr_transitions` із `reason_code`, `head_sha`, `base_sha`, `agent_id`, `batch_id`, `actor`, `at`.
Заборонено змінювати стан поза цим модулем.

---

## 1. Стани PR

| Стан | Значення | Хто входить |
|---|---|---|
| `DEVELOPING` | агент працює, PR відкритий або ще ні | агент / синхронізація |
| `WAITING_CI` | PR створено, обов'язкові перевірки ще не завершені | `prd` при появі PR |
| `READY` | всі умови §15 виконані на поточному HEAD | `prd` (readiness evaluator) |
| `QUEUED` | у черзі інтеграції, чекає вікна батчу | `prd` |
| `BATCHED` | включений у зафіксований склад батчу | `prd` (batch seal) |
| `INTEGRATION_TESTING` | виконуються інтеграційні перевірки батчу | `prd` |
| `CONFLICT` | виявлено Git-конфлікт | `prd` |
| `FIX_REQUIRED` | потрібне виправлення коду/тестів | `prd` |
| `WAITING_RETRY` | чекає повторної спроби (інфраструктурна помилка) | `prd` |
| `BLOCKED` | інтеграція неможлива без зовнішньої дії | `prd` / власник |
| `MERGING` | merge у `main` виконується | `prd` (під lock) |
| `MERGED` | підтверджено присутність комітів у `main` | `prd` (ancestry check) |
| `CLOSED` | PR закрито без інтеграції | людина/агент |
| `MANUAL_INTERVENTION` | потрібне рішення власника | `prd` / власник |

Deployment-стани (`PENDING`, `BUILDING`, `DEPLOYING`, `DEPLOYED`, `FAILED`, `ROLLED_BACK`, `DEPLOY_UNKNOWN`) зберігаються **окремо** в `releases`/`deployments` і не змішуються зі станами PR (§16).

---

## 2. Таблиця переходів PR

| # | З | У | Тригер | Guard (усі умови) | Побічні ефекти |
|---|---|---|---|---|---|
| T1 | — | `DEVELOPING` | PR створено / задача призначена | — | реєстр задач, `agent_id`, `head_sha` |
| T2 | `DEVELOPING` | `WAITING_CI` | PR відкрито (не draft) | base = `main` | оновлення статус-коментаря |
| T3 | `WAITING_CI` | `READY` | усі required checks `success` | усі умови §15 | `train-ready` |
| T4 | `WAITING_CI` | `WAITING_CI` | check `failure/error/cancelled` | — | статус-коментар із причиною; без лейбла зміни |
| T5 | `READY` | `QUEUED` | вікно батчу відкрите | немає `hold`, немає невиконаних `depends_on` | `train-queued` (знімає `train-ready`) |
| T6 | `READY` | `BLOCKED` | ручне блокування / залежність / policy | — | `train-blocked`, подія `POLICY_BLOCKED`/`DEPENDENCY_BLOCKED` |
| T7 | `QUEUED` | `BATCHED` | батч зафіксовано | склад батчу ≤ 10, `main_sha` записано | `train-testing` |
| T8 | `BATCHED` | `INTEGRATION_TESTING` | старт інтеграційних перевірок | батч має валідний integration SHA | слоти зарезервовано |
| T9 | `INTEGRATION_TESTING` | `CONFLICT` | Git-конфлікт під час застосування | — | `train-conflict`, подія `MERGE_CONFLICT`/`BATCH_CONFLICT`, файли конфлікту |
| T10 | `INTEGRATION_TESTING` | `FIX_REQUIRED` | перевірки батчу `failure` (відтворювано) | помилка не інфраструктурна | `train-fix-required`, подія з логами, задача агентові |
| T11 | `INTEGRATION_TESTING` | `WAITING_RETRY` | інфраструктурна помилка | `retry_count < 2` | інкремент retry, повторна постановка |
| T12 | `INTEGRATION_TESTING` | `MERGING` | усі перевірки зелені | `main_sha` не змінився, SHA вихідних PR не змінилися, дерево еквівалентне протестованому | merge lock, запис intent |
| T13 | `MERGING` | `MERGED` | `main` містить merge, ancestry підтверджено | `git merge-base --is-ancestor <head> main` для кожного PR | зняття `train-*`, реліз, подія `MERGED`, worktree → `MERGED_IDLE` |
| T14 | `MERGING` | `MANUAL_INTERVENTION` | merge не підтверджено / частковий стан | — | зупинка черги, reconciliation, повідомлення власнику |
| T15 | `CONFLICT` | `FIX_REQUIRED` | агент підтвердив прийняття задачі | — | зняття `train-conflict` |
| T16 | `FIX_REQUIRED` | `WAITING_CI` | агент оновив PR (новий HEAD) | гілка = та сама | інвалідація старих результатів |
| T17 | `WAITING_RETRY` | `QUEUED` | retry дозволено | слоти доступні | — |
| T18 | `BLOCKED` | `READY` | блокування знято | умови §15 знову виконані | — |
| T19 | будь-який | `CLOSED` | PR закрито | — | прибирання лейблів, звільнення задачі |
| T20 | `READY`/`QUEUED` | `MANUAL_INTERVENTION` | 3 невдалі спроби / ліміт очікування 6 год | — | ескалація власнику |
| T21 | `MERGED` | — (термінальний) | — | — | спостереження припиняється (§27) |
| T22 | `INTEGRATION_TESTING` | `QUEUED` | склад батчу змінено / батч скасовано до merge | merge ще не почався | повернення в чергу без втрати позиції за `ready_at` |

**Інваріанти:**
- `READY` неможливий, якщо хоч один required check відсутній або не від поточного HEAD.
- `MERGED` неможливий без підтвердженого ancestry.
- Зміна `head_sha` з `QUEUED`/`BATCHED`/`INTEGRATION_TESTING` → назад у `WAITING_CI` (T16-варіант), результати інвалідуються.
- `CLOSED` і `MERGED` — термінальні.
- Один PR не може бути в двох батчах одночасно.

---

## 3. Лейбли ↔ стани

| Стан | Статусний лейбл |
|---|---|
| `READY` | `train-ready` |
| `QUEUED` | `train-queued` |
| `BATCHED`, `INTEGRATION_TESTING` | `train-testing` |
| `CONFLICT` | `train-conflict` |
| `FIX_REQUIRED` | `train-fix-required` |
| `BLOCKED`, `MANUAL_INTERVENTION` | `train-blocked` |
| `MERGED`, `CLOSED` | — (лейбли знято) |
| модифікатор | `train-priority` |
| службовий PR | `train-internal` |

Сінхронізація — ідемпотентна: зайві статусні лейбли знімаються, відсутній додається, `train-priority`/`train-internal` не чіпаються.

---

## 4. Стани Worktree (§35)

| Стан | Дозволяє видалення | Коментар |
|---|---|---|
| `ACTIVE` | ні | щойно створений/використовується |
| `DEVELOPING` | ні | є активна задача |
| `TESTING` | ні | виконується job |
| `WAITING_FOR_MERGE` | ні | PR у черзі |
| `FIX_REQUIRED` | ні | агент має виправити |
| `MERGED_IDLE` | так (за TTL) | merge завершено, чат може бути активним |
| `REUSABLE` | так (за TTL) | готовий до перевикористання |
| `PINNED` | **ніколи** | закріплений вручну |
| `CLEANUP_PENDING` | так (після перевірок) | заплановано очищення |
| `CLEANUP_BLOCKED` | ні | причина в `cleanup_reason` |
| `REMOVED` | — | термінальний, запис лишається |
| `RECOVERY_REQUIRED` | ні | каталог відсутній/пошкоджений |

Переходи: `ACTIVE → DEVELOPING → TESTING → WAITING_FOR_MERGE → MERGED_IDLE → REUSABLE`; з будь-якого активного → `PINNED`; `REUSABLE → CLEANUP_PENDING → REMOVED` або `CLEANUP_PENDING → CLEANUP_BLOCKED`; `REMOVED → RECOVERY_REQUIRED → ACTIVE` (відновлення старого чату).

---

## 5. Стани тестового job

`QUEUED → RESERVED → STARTING → RUNNING → FINISHING → PASSED | FAILED | CANCELLED | TIMED_OUT | INFRA_ERROR`

- `RESERVED` → слоти списані; повернення можливе лише через `RELEASE` після підтвердження завершення процесів.
- `RUNNING` без heartbeat > 3 інтервалів → `INFRA_ERROR` (не `FAILED`), слот **не** звільняється до фізичної перевірки.
- `TIMED_OUT` → kill дерева → `FINISHING` → звільнення.
- `PASSED`/`FAILED` пишуть результат у кеш лише з повним ключем.

---

## 6. Стани батчу

`COLLECTING → SEALED → BUILDING → TESTING → READY_TO_MERGE → MERGING → MERGED | PARTIAL | FAILED | CANCELLED`

- `SEALED` — склад незмінний.
- `PARTIAL` — частина PR інтегрована, частина виключена (з причинами).
- `CANCELLED` — лише до `MERGING`.

---

## 7. Стани релізу/deployment

`PENDING → BUILDING → BUILT → DEPLOYING → DEPLOYED | FAILED`; окремо `ROLLED_BACK`, `DEPLOY_UNKNOWN`.

- `DEPLOY_UNKNOWN` — результат зовнішньої операції невизначений → блокує чергу релізів до reconciliation (§48).
- `ROLLED_BACK` — термінальний для конкретної спроби; створюється новий реліз.

---

## 8. Де це живе

| Сутність | Таблиця | Термінальні стани |
|---|---|---|
| PR | `pull_requests.state` + `pr_transitions` | `MERGED`, `CLOSED` |
| Worktree | `worktrees.state` | `REMOVED` |
| Job | `test_jobs.state` | `PASSED`, `FAILED`, `CANCELLED`, `TIMED_OUT`, `INFRA_ERROR` |
| Batch | `batches.state` | `MERGED`, `PARTIAL`, `FAILED`, `CANCELLED` |
| Release | `releases.state` | `DEPLOYED`, `ROLLED_BACK` |

Перехід у термінальний стан робить запис незмінним (окрім аудиторських полів).
