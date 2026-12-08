# CI-PROVIDERS — уніфікований адаптер CI/CD і публікація статусів

Статус: **нормативний** (специфікація W1/W2, приймання — W6). Версія: 1.0. Дата: 2026-12-08.
Джерела: [MASTER-PLAN.md](./MASTER-PLAN.md) §6, §8, §11–13, §15, §17, §57–58, §60–61;
[ARCHITECTURE.md](./ARCHITECTURE.md) §5, §7–8; [DECISIONS.md](./DECISIONS.md) ADR-002, ADR-006, ADR-012, ADR-013;
[GAP-ANALYSIS.md](./GAP-ANALYSIS.md) §12–13, PROD-1, PROD-2, PROD-7.
Нормативні слова: **ПОВИНЕН / ЗАБОРОНЕНО** = MUST / MUST NOT, **СЛІД** = SHOULD, **МОЖЕ** = MAY (RFC 2119).

## 1. Політика незалежності від провайдера

**П-1.** Система ПОВИННА бути незалежною від CI/CD-провайдера (§12). Код поза `src/providers/**` ЗАБОРОНЕНО імпортувати провайдерський API; усе інше спілкується лише через `CiProvider` (§2) і `Local Test Scheduler` (§8).
**П-2.** Якщо провайдер уже налаштований — СЛІД використовувати його; перенесення Jenkins↔Woodpecker без об'єктивної необхідності ЗАБОРОНЕНО (§12), міграція — лише новим ADR зі `supersedes`.
**П-3.** Аудит 2026-12-08: Actions — 0 workflows, Jenkins, Woodpecker і self-hosted runner — відсутні. «Уже налаштованого» провайдера не існує, тому `Local Runner Provider` є **основним**, а не тимчасовим (ADR-002). Резолвер `ci_provider = auto` (§58) ПОВИНЕН детерміновано повертати `local-runner` і фіксувати рішення в `events`.
**П-4.** Провайдер ЗАБОРОНЕНО мати власний пул воркерів: він лише формує `TestJob` і передає його планувальнику; слоти виділяє виключно `Local Test Scheduler` (§6, §8).
**П-5.** **Явно:** 4 Jenkins executors **плюс** 4 Woodpecker executors = 8 одночасних воркерів — пряме порушення §13 і §6. Ліміт один, глобальний: `MAX_CONCURRENT_TEST_WORKERS = 4`; «по чотири на провайдера» ЗАБОРОНЕНО.
**П-6.** Віддалені й хмарні fallback runners ЗАБОРОНЕНІ (§13). Віддаленим МОЖЕ бути лише control-plane (controller/server); тести фізично виконуються на локальній машині.
**П-7.** Провайдер не є джерелом істини про якість: істина — рядок `test_jobs` + `results_cache` для точного `(sha, tree_sha, config_hash, lock_hash, env_hash)` (ARCHITECTURE §5, інваріант 5).

## 2. Інтерфейс `CiProvider`

```ts
type ProviderId = 'local-runner' | 'jenkins' | 'woodpecker' | 'github-actions';
type CheckContext = 'prd/typecheck' | 'prd/lint' | 'prd/build' | 'prd/routes' | 'prd/secrets';
type CheckState = 'pending' | 'success' | 'failure' | 'error';  // стани GitHub Commit Status

interface RepoRef { owner: string; repo: string; repoId: number }
interface EnvFingerprint { configHash: string; lockHash: string; envHash: string; node: string; npm: string }

/** Перевірки одного точного SHA; ідемпотентний за (sha, contexts, fingerprint). */
interface CheckRequest {
  repo: RepoRef; sha: string; treeSha: string; ref: string;        // refs/pull/N/head | refs/heads/main
  contexts: CheckContext[]; worktreePath: string;
  agentId: string; sessionId: string; prNumber?: number; batchId?: string;
  priority: 0 | 1 | 2 | 3 | 4;                                    // §9; integration → 1
  requiredSlots?: number;                                         // §7; за замовчуванням 1
  fingerprint: EnvFingerprint; idempotencyKey: string;              // sha:contexts:fingerprint
}
/** Дескриптор запуску: по одному TestJob на кожен контекст. */
interface CheckRunHandle { provider: ProviderId; runId: string; jobIds: Record<CheckContext, string>; startedAt: string }
interface CheckResult {
  context: CheckContext; state: Exclude<CheckState, 'pending'>; sha: string; treeSha: string; jobId: string;
  exitCode: number | null; durationMs: number; cacheHit: boolean;
  logUrl: string;            // http://127.0.0.1:4780/jobs/<jobId>/logs
  summary: string;           // ≤ 140 символів → GitHub description (§3.2)
  finishedAt: string; fingerprint: EnvFingerprint;
}
interface CompletionEvent { provider: ProviderId; runId: string; sha: string; treeSha: string;
  results: CheckResult[]; aggregate: CheckState; emittedAt: string }
interface StatusPost { sha: string; context: CheckContext; state: CheckState; description: string; targetUrl: string }
interface DeploymentStatus { environment: 'production'; releaseId: string; sha: string;
  state: 'queued' | 'in_progress' | 'success' | 'failure' | 'error'; detail: string; updatedAt: string }

/**
 * Єдиний контракт CI/CD. LocalRunnerProvider — повна реалізація, решта — заглушки (§4–6).
 * Методи ПОВИННІ бути ідемпотентними за власними ключами; помилка транспорту повертається
 * як стан 'error', а не як виняток/крах процесу.
 */
interface CiProvider {
  readonly id: ProviderId;
  readonly capabilities: { logs: boolean; cancel: boolean; rerun: boolean;
    deployment: boolean; rollback: boolean; nativeStatuses: boolean };
  /** Запустити перевірки SHA; повертає handle негайно, результат — через getResult/onComplete. */
  startCheck(req: CheckRequest): Promise<CheckRunHandle>;
  /** Поточний/фінальний результат контексту; null — запису ще немає (≠ success). */
  getResult(runId: string, context: CheckContext): Promise<CheckResult | null>;
  /** Логи: URL локального переглядача + опційно текст, обрізаний за maxBytes. */
  getLogs(runId: string, context: CheckContext, opts?: { maxBytes?: number }):
    Promise<{ url: string; text?: string; truncated: boolean }>;
  /** Підписка на завершення; повертає відписку. Подія доставляється рівно один раз. */
  onComplete(listener: (e: CompletionEvent) => void): () => void;
  /** Скасування; слоти звільняються лише після підтвердженого завершення дерева процесів (§10, §48). */
  cancel(runId: string, reason: string): Promise<void>;
  /** Повторний запуск; ЗОБОВ'ЯЗАНИЙ спершу опублікувати 'pending' по кожному контексту (§3.4). */
  rerun(runId: string, contexts?: CheckContext[]): Promise<CheckRunHandle>;
  /** Публікація статусу в GitHub — єдина точка запису статусів у системі (§9). */
  publishStatus(post: StatusPost): Promise<{ statusId: number; deduplicated: boolean }>;
  /** Integration pipeline батчу: ті самі контексти на integration SHA, priority P1. */
  startIntegrationPipeline(req: CheckRequest & { batchId: string }): Promise<CheckRunHandle>;
  /** Deployment pipeline; контролер викликає лише під deployment lock (§44). */
  startDeploymentPipeline(req: { releaseId: string; sha: string; artifactPath: string; checksum: string }):
    Promise<DeploymentStatus>;
  getDeploymentStatus(environment: 'production', releaseId: string): Promise<DeploymentStatus>;
  /** Штатний rollback на попередній перевірений реліз, без перезбирання (§45). */
  rollback(environment: 'production', toReleaseId: string, reason: string): Promise<DeploymentStatus>;
}
```

Заглушки ПОВИННІ кидати типізовану `NotConfigured(providerId, missingConfigKeys)` — не «тихий» fallback і не порожній `success`.

## 3. `LocalRunnerProvider`

### 3.1 Мапінг перевірок на `TestJob`

| GitHub context | Команда (ADR-013) | Required v1 | Слотів | Timeout | Пріоритет |
|---|---|---|---|---|---|
| `prd/typecheck` | `npx tsc -b` | так | 1 | `test_timeout_s` 1200 | P2 |
| `prd/lint` | `npx eslint . --max-warnings=0` | так, після W0-02 (PROD-1) | 1 | `test_timeout_s` 1200 | P2 |
| `prd/build` | `npm run build` (Vite 5 + prerender puppeteer, PROD-7) | так | 1 | `build_timeout_s` 1500 | P2 |
| `prd/routes` | `node scripts/generate-routes.ts` + `git diff --exit-code -- prerender-routes.json public/sitemap.xml` | так | 1 | `test_timeout_s` 1200 | P2 |
| `prd/secrets` | скан: `.env` не в git; у diff немає `sk-`, `gho_`, `service_role` | так | 1 | `test_timeout_s` 1200 | P2 |

Таймаути й імена конфіг-ключів — з [LOCAL-TEST-SCHEDULER.md](./LOCAL-TEST-SCHEDULER.md) §8, вони єдині для всіх провайдерів. `check_context` додатково включає `prd/unit` і `prd/e2e` (LTS §3): вони існують, але стають required лише в W2 (ADR-013). `prd/build` запускає prerender через puppeteer: службові процеси браузера не є окремим воркером, але враховуються в контролі ресурсів (§7). Integration-прогін батчу — той самий набір із priority P1 (§9, §30).

### 3.2 Публікація статусів

`POST /repos/{owner}/{repo}/statuses/{sha}` з тілом `{ state, context, description, target_url }`. `target_url` ПОВИНЕН вказувати на локальний переглядач логів `http://127.0.0.1:4780/jobs/<jobId>/logs` (маршрут LTS §11; ззовні недоступний — це прийнятно й бажано: жодних публічних портів, §17). Повторний запуск — `POST /jobs/{id}/retry {mode:'manual'|'infra'}` (LTS §11), що створює новий `job_id`. `description` детермінований: `"<стан> <контекст> · <тривалість> · <sha7>"`, напр. `"OK build 214s · 24728f0"`, обрізається до 140 символів. Токени й шляхи в `description`/`target_url` ЗАБОРОНЕНО.

### 3.3 Required contexts (v1)

`prd/typecheck`, `prd/lint`, `prd/build`, `prd/routes`, `prd/secrets` — усі п'ять ПОВИННІ бути присутні на HEAD SHA зі станом `success` для переходу в `READY` (§15). Перелік задається **кодом конфігу `prd`**, не файлом у репозиторії, тому PR не може його змінити (§57).

### 3.4 Ідемпотентність

Ключ `(sha, context, state, description_hash, target_url)` з унікальним індексом у `statuses_published` (таблиця узгоджена з LTS §11 і TEST-PLAN.md §4). Повторна публікація того самого ключа — no-op із поверненням збереженого `statusId` і `deduplicated=true`, без HTTP-запиту. **Пропуск ЗАБОРОНЕНО:** `rerun` спершу публікує `pending` по кожному контексту, тому старий `success` ніколи не перекриває новий запуск, а відсутній статус ніколи не трактується як зелений (§15, §11).

### 3.5 Обмеження частоти

Статуси йдуть через спільний `github`-клієнт із бюджетом §8, з пріоритетом вищим за polling; максимум 2 спроби на статус, далі `statuses_published.state='deferred'` і reconciliation (§8).

## 4–6. Заглушки: Jenkins, Woodpecker, GitHub Actions

| Провайдер | Що потрібно для реалізації | Чому не зараз | Умови запуску |
|---|---|---|---|
| Jenkins (§4) | `baseUrl`, `jobNameTemplate` `prd-${context}-${sha7}`, `credentialsId` (Jenkins Credentials, не файл), `nodeLabels` `prd-local-win`, `crumbIssuer`; виділені локальні agents (§13) | Jenkins відсутній і не встановлюється для v1; дає другу точку запуску тестів і другий облік слотів (§8) | Controller уже існує й використовується проєктом; ≥1 локальний agent із label, закріпленим лише за `prd`; адаптер кличе `scheduler.submit()`; новий ADR `supersedes` ADR-002 |
| Woodpecker (§5) | `serverUrl`, `repoFilter` `pampukhaleo/pampukha-web-space`, `eventFilter` `pull_request`/`push`, `pipelineSelector`, `WOODPECKER_TOKEN`, виділений локальний agent (§13) | Сервер відсутній; дублює планувальник; окремий контроль ліміту | Ті самі, що для Jenkins, плюс підтверджена відсутність cloud agents у конфігурації сервера |
| Actions self-hosted (§6) | Локальний runner, workflow-крок, що кличе `prd` HTTP API і чекає результату | **Ризик:** runner створює другу точку входу для тестів і обходить планувальник (порушення §8 «єдина точка запуску»; саме тому ADR-002 його відкинув) | Лише як тонкий клієнт: ЗАБОРОНЕНО запускати `npm`/`tsc`/`eslint`/`vite` у кроці workflow; обов'язковий source-check на заборонені команди, інакше `prd/runner-bypass` = `failure` |

## 7. Семантика статусів і трактування диспетчером

| Стан / ситуація | Значення | Трактування |
|---|---|---|
| `pending` | запуск прийнято | НЕ зелений; PR лишається `WAITING_CI`, readiness не обчислюється |
| `success` | exit 0 для точного fingerprint | Зелений лише для цього `(sha, tree, config, lock, env)`; інакше ігнорується |
| `failure` | відтворювана помилка коду/конфігу | `FIX_REQUIRED` + задача відповідальному агенту (§29) |
| `error` | інфраструктурна помилка | Retry ≤ 2 (§11), далі `CI_INFRASTRUCTURE_FAILURE`; агент не звинувачується |
| Відсутній required | статусу немає | НЕ зелений: блок `WAITING_CI` + `train-blocked`, ескалація |
| Очікуваний (у списку, не створений) | never posted | НЕ зелений; те саме, що «відсутній» |
| `cancelled` | скасовано (batch, timeout, kill) | НЕ зелений; `WAITING_RETRY`, потрібен новий запуск |
| Застарілий (sha ≠ HEAD PR) | інший commit | Анулює готовність (§15); у readiness не враховується |
| `skipped` / `neutral` | політика репозиторію | v1: для required ЗАБОРОНЕНО; дозволено лише необов'язковим контекстам |

Ліміти полів: `context` ≤ 100 символів, `description` ≤ **140** (обрізання до 137 + `...`), `target_url` ≤ 255. Перевищення — помилка валідації до відправки, не мовчазне обрізання на боці GitHub.

## 8. Обмеження частоти та надійність

Бюджет 5000 req/h: статуси ≤ 1000, polling/reconcile ≤ 2000, мутації (labels, comments, merge) ≤ 1200, резерв ≥ 800. Кешування: `ETag`/`If-None-Match` для `GET /pulls` і `GET /commits/{sha}`; відповідь `304` не витрачає квоту, тому СЛІД кешувати все, що читається частіше ніж раз на 60 с. Polling — один на репозиторій, не на PR (§17). Backoff: full-jitter exponential, база 1 с, кап 60 с, максимум 5 спроб; `403` з `X-RateLimit-Remaining: 0` → сон до `X-RateLimit-Reset + 2 с`; `429` → `Retry-After`; secondary rate limit → пауза ≥ 60 с і паралелізм 1; після 5 невдач — circuit breaker на 5 хв і стан `degraded`. **Out-of-band:** якщо GitHub недоступний > 5 хв, статуси пишуться в `statuses_published` (`queued`) і доставляються reconciliation-ом ≤ 60 с після відновлення; старші за 24 год — інцидент `STATUS_DELIVERY_STALE`. Кеш НІКОЛИ не є джерелом зеленого статусу — лише економією запитів.

## 9. Безпека статусів (§57)

Статуси МОЖЕ писати лише ідентичність диспетчера; PR ЗАБОРОНЕНО призначати собі зелений статус. Чотири бар'єри: **(а)** токен існує лише в процесі `prd` (env/keyring, ADR-006), у worktree агента й тестових процесах його немає (§56); **(б)** єдиний код-шлях `publishStatus` викликається лише з обробника завершення `TestJob` — HTTP API не має маршруту публікації статусу, CLI не має такої команди; **(в)** перед публікацією перевіряється наявність завершеного `test_jobs` із тим самим `sha`+`tree_sha`, створеного нашим runner-ом, інакше відмова + інцидент `UNAUTHORIZED_STATUS_WRITE`; **(г)** зміни `.github/**`, `scripts/**`, конфігу `prd` і `package.json` scripts у PR позначаються `sensitive` і не можуть змінити набір required contexts (§57). Reconciliation порівнює автора статусів з очікуваним логіном диспетчера: чужий статус на required-контексті → не зелений + інцидент. Борг: PAT є owner-scoped (ADR-006), тому поділ у v1 **декларативний + детективний**, технічним стає з App (§10). Токен ЗАБОРОНЕНО логувати; маскування — у `github`-клієнті, не в місцях виклику.

## 10. Міграція на GitHub App (W6)

Права: `contents: write` (merge у `main`, push у `gh-pages`), `statuses: write`, `pull_requests: write`, `issues: write` (лейбли й статусний коментар), `metadata: read`; `checks: write` — опційно для анотацій (W7, не блокує v1). Scope встановлення: **лише** `pampukhaleo/pampukha-web-space` (selected repositories, не «all repositories», не організація). Ключ — `%LOCALAPPDATA%\prd\app-private-key.pem` під DPAPI, поза репозиторієм; installation token TTL 1 год, оновлення на 50-й хвилині. Ротація ключа кожні 90 днів, два активні ключі з перекриттям 7 днів; після 14 днів зеленого App-режиму owner PAT відкликається. Дії власника (owner, W6): створити App, встановити на репозиторій, згенерувати ключ, відкликати PAT.

## 11. Приймальні тести (передаються в TEST-PLAN.md)

Ідентифікатори `CIP-U*` — unit-рівень адаптера (тип `U` у TEST-PLAN.md); наскрізні сценарії мають канонічні ID `A60-*`/`A61-*` і тут не дублюються.

| ID | Сценарій (unit, `src/providers`) | Канонічний сценарій |
|---|---|---|
| CIP-U01 | П'ять контекстів мапляться на 5 `TestJob` із `check_context` і `required_slots=1` | A60-01 |
| CIP-U02 | `rerun` публікує `pending` першим; старий `success` не зараховується | A60-07 |
| CIP-U03 | Дублікат публікації → `deduplicated=true`, 0 зайвих запитів у журналі Fake GitHub | A60-09 |
| CIP-U04 | Черга: п'ятий job очікує, фактично ≤ 4 воркери | A61-01, A61-02 |
| CIP-U05 | `ci_provider=jenkins` → `NotConfigured`, без fallback і без запуску тестів | A61-05 |
| CIP-U06 | `403`/`429` → backoff, статуси доставлені після reset | A60-14, A60-15 |
| CIP-U07 | Статус на застарілому SHA не робить PR зеленим | A60-19 |
| CIP-U08 | Чужий статус на required-контексті → не зелений + інцидент | A60-18 |

## 12. Відкриті питання

1. **`target_url`** на `127.0.0.1:4780` недоступний з GitHub UI поза машиною власника; варіанти — `file://`-лог або лише job-id у description. Рішення: owner, W2.
2. **`prd/routes` diff-гейт** залежить від детермінованості `scripts/generate-routes.ts`; якщо генератор нестабільний, контекст лишається необов'язковим. Рішення: owner, W1-07.
3. **`checks: write`** потрібні лише для анотацій; вирішується разом з App-реєстрацією. Рішення: owner, W6.
