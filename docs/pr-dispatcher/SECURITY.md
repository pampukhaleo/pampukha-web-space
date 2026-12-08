# SECURITY — повноваження, секрети й безпека виконання

Статус: **нормативний**. Версія 1.0. Дата: 2026-12-08.
Джерело вимог: [MASTER-PLAN.md](./MASTER-PLAN.md) §14, §25–29, §56–57, §73. Рішення: [DECISIONS.md](./DECISIONS.md) — ADR-006 (PAT→App), ADR-009 (shadow), ADR-012 (порядок блокувань), ADR-014 (автозапуск). Пов'язані: [OPERATIONS.md](./OPERATIONS.md), [ARCHITECTURE.md](./ARCHITECTURE.md), `DISPATCHER-RULES.md`, `AGENT-PROTOCOL.md`, `DEPLOYMENT.md`, `TEST-PLAN.md`, `AGENTS.md`.
Нормативні слова: **ПОВИНЕН / ПОВИНЕН НЕ** — обов'язково; **РЕКОМЕНДОВАНО** — відхилення лише з новим ADR; будь-яке відхилення = інцидент у `events` (§9). Секрети в документі не наводяться — лише назви.
Факти: публічний репо `pampukhaleo/pampukha-web-space`; `main` без захисту й без rulesets; PR-процес відсутній; `.env` закомічений (SEC-S1); один owner-PAT (`repo`, `read:org`, `gist`, `delete_repo`); production = GitHub Pages (`gh-pages`, CNAME `leonforge.com`); машина містить дані й облікові дані власника.

## 1. Модель загроз

### 1.1 Активи

| Актив | Цінність | Де живе | Шкода |
|---|---|---|---|
| Код і гілки | продукт, історія | GitHub + worktree | бекдор у прод через реліз |
| Deploy path (`gh-pages`, CNAME) | бренд | GitHub Pages | підміна сайту, фішинг під `leonforge.com` |
| Supabase (URL, publishable, **service_role**) | дані користувачів | `.env` (публічні) / поза репо (service_role) | читання/видалення даних, обхід RLS |
| Машина власника (`%USERPROFILE%`, `~/.ssh`, keyring `gh`) | усе життя власника | Windows-профіль | повна компрометація |
| GitHub токен (PAT) | запис у будь-яку гілку, `delete_repo` | env User / keyring | force-push, видалення репо, підробка статусів |
| Артефакти + стан диспетчера (`dist`, `state`, `events`) | те, що бачить світ; доказова база | `infra/state`, `gh-pages` | розгортання чужого артефакту, приховування слідів |

### 1.2 Супротивники

| ID | Супротивник | Вектор | Контрзахід |
|---|---|---|---|
| A1 | Зловмисний/чужий PR | `package.json` scripts, config-файли, назви файлів, коментарі | §7 allowlist, sensitive-path gate |
| A2 | Скомпрометована залежність | `postinstall`, transitive deps | `npm ci --ignore-scripts`, review lock-diff |
| A3 | Prompt-injected агент | текст PR/issue/README як «інструкція» | §2 права, §4 секрети не в env тестів |
| A4 | Помилковий диспетчер | невірний merge, повторний deploy, чужий kill | інваріанти в коді (ARCHITECTURE §5), fencing, shadow (ADR-009) |
| A5 | Обхід власником або процес поза Scheduler | прямий push у `main`, ручний deploy, ручний runner | §6 + `reconcile`-детекція, §8 виявлення неврахованих процесів |

### 1.3 Межі довіри

| Межа | Рівень довіри | Контрзахід |
|---|---|---|
| агент → `prd` (HTTP `127.0.0.1:4780`) | **недовірений ввід**: команди, шляхи, job-параметри | bearer-токен, валідація, path-traversal (§8) |
| `prd` → GitHub (HTTPS + PAT/App JWT) | довірений канал, але один ідентифікатор до W6 | §2.2, §3 |
| тест-процес → машина | **найслабша**: код PR під тим самим Windows-користувачем | allowlist-команди, env без прод-секретів, Job Object (§7) |
| репо → публіка | усе в git публічне **назавжди**, включно з історією | §4, §5 |

## 2. Розподіл повноважень (§56)

### 2.1 Матриця «актор × здатність»

**A** — дозволено, **D** — заборонено, **C** — з умовою.

| Здатність | Агент | `prd` | Test Scheduler | Deploy Controller | Owner | Механізм |
|---|---|---|---|---|---|---|
| Push у власну `agent/*` | A | A | D | D | A | ізоляція worktree (§25), ADR-011 |
| Push у `main` | **D** | A (лише merge) | D | D | C (аварійно) | v1: політика + детекція; W6: ruleset + App без bypass |
| Merge PR | **D** | A | D | D | C | ADR-001 (єдиний writer), lock `repo+main`, fencing |
| Production deploy | **D** | D | D | A | C | ADR-014, один deployment на environment |
| Редагувати CI-конфіг / правила | C (через PR + review) | D (не сам собі) | D | D | A | sensitive-path gate (§7) |
| Публікувати статуси `prd/*` | **D** | A | C (лише через `prd`) | D | A | єдина точка — `github.createStatus()` |
| Читати прод-секрети | **D** | A (лише PAT/App key) | D | D (лише артефакт) | A | §4 env-allowlist, DPAPI |
| Читати чужий worktree | C (лише власний) | A | C (лише job-каталог) | D | A | §8 path-checks, ACL |

### 2.2 Реальність v1 (ADR-006): політика, а не права

`prd` працює під **одним owner-PAT**, тому «агент не може пушити в `main`» технічно не забезпечено. Компенсаційні контролі (усі обов'язкові):
1. PAT існує лише в процесі `prd`; агенти авторизуються локальним API-токеном (§8.2), а не GitHub-токеном.
2. **Post-hoc детекція**: `reconcile` (60 с) порівнює коміти `main` із `after_sha` батчів → коміт без батчу = `UNAUTHORIZED_MAIN_WRITE` + подія власнику.
3. **Pre-push hook** у кожному worktree (`core.hooksPath=infra/hooks`): блокує `main`, `+refspec`, `--force`. Раннє попередження, не гарантія (обходиться `--no-verify`).
4. PAT ротується, scopes не розширюються, `delete_repo` — лише вручну.
5. **W6 = умова автономного merge**: App (§3) ПОВИНЕН бути встановлений до першого `auto_merge` (понад умови ADR-009).

### 2.3 Безумовні заборони (§14, §46, §57)

Агент ПОВИНЕН НЕ: пушити в `main`; merge; керувати чергою; створювати конкуруючий PR Train; змінювати чужі гілки; deploy; вимикати перевірки; обходити branch protection; призначати собі зелений статус; читати прод-секрети. `prd` ПОВИНЕН НЕ: `force push`/`reset main`, авто-відкат необоротних міграцій, зміна власних правил чи required checks.

## 3. План GitHub App (W6, ADR-006)

| Право | Рівень | Навіщо |
|---|---|---|
| `contents` | **write** | `integration/train-*`, merge у `main`, читання файлів |
| `pull_requests` | **write** | службові PR `[PR TRAIN] Batch NNN`, статусний коментар, review |
| `statuses` | **write** | `prd/typecheck`, `prd/lint`, `prd/build`, `prd/routes`, `prd/secrets` |
| `issues` | **write** | 8 службових лейблів (§24) |
| `metadata` | **read** | обов'язкове для будь-якого App |
| `actions` | **none** | Actions не використовуються (ADR-002) |
| `administration` | **none** | ruleset/branch protection змінює лише людина |

- **Scope встановлення**: `Only select repositories` → рівно `pampukhaleo/pampukha-web-space`; org-wide заборонено.
- **Ключ**: `infra\state\github-app\leonforge-dispatcher.pem`, **поза обома git-репо**, шифрований DPAPI (`ProtectedData.Protect`, `CurrentUser`), ACL лише власник. У репо — тільки `app_id`/`installation_id`.
- **Мінтінг**: при старті JWT (RS256, `iat=now−60`, `exp=now+540`) → `POST /app/installations/{id}/access_tokens` → токен на 1 год; оновлення за 10 хв до `expires_at`; на `401` — один re-mint, далі `GITHUB_AUTH_FAILED` + `prd pause`.
- **Ротація**: новий ключ у UI → перекриття ≤ 7 діб → оновити DPAPI-файл → рестарт → `prd status` показує новий `token_fingerprint` → `Revoke` старого. **Інцидент**: `Revoke all tokens` + видалення installation + `prd pause` + розслідування за `events`.

## 4. Секрети (§56)

| Місце | Що | Умова |
|---|---|---|
| Змінні середовища користувача (scope User) | `PRD_GITHUB_TOKEN` (v1) | не Machine, не профіль PowerShell |
| DPAPI-файл поза репо | ключ App | ACL лише власник |
| `state\api-token` | локальний API-токен | генерується при кожному старті (§8.2) |
| `.env` / `.env.local` локально (поза git) | `VITE_*` + connector key | лише після SEC-S1, обидва в `.gitignore` |
| GitHub Actions secrets | **не використовуються** | Actions відсутні; інакше — окремий ADR |

ПОВИНЕН НЕ: у git (будь-яка гілка й історія), у `dist/` (усе в бандлі публічне), у логах, у PR/issue-коментарях, у `events.payload`, у назвах файлів/гілок, у фікстурах тестів, у артефактах, у stack traces, у відповідях API/дашборду, в env тестів для недовіреного коду.
**Маскування** — єдина точка `src/log.ts`, не місця виклику: (1) за ключем `/(?i)(token|secret|password|authorization|api[-_]?key|private[-_]?key|bearer|credential)/` → `***`; (2) за значенням — при старті завантажуються хуші відомих секретів, будь-який збіг замінюється (ловить секрет без ключа); (3) PEM-блоки → `[REDACTED_PEM]`; (4) `Authorization: Bearer ***`; (5) тіла `POST /jobs` і `/control/*` не логуються (лише `command_id`+`job_id`); (6) `VITE_*` не секрет, але connector key маскується до кінця ротації (§5).
**Обов'язковий redaction-тест** (`SEC-T12`): `npm run test:redaction` проганяє фікстуру з підробними секретами через logger, `events`, HTTP-відповіді й `grep` по `dist/`; критерій — **0** входжень; тест входить у required check `prd/secrets`, падіння = червоний PR.

## 5. SEC-S1 — ремедіація закоміченого `.env`

**Факт**: `.env` відслідковується git у публічному репо. Вміст: `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY`, `VITE_SUPABASE_PROJECT_ID`, `VITE_LOVABLE_CONNECTOR_GOOGLE_ANALYTICS_API_KEY`.
**Чому `VITE_*` — public-by-design**: Vite інлайнить `import.meta.env.VITE_*` у бандл на етапі складання, значення видно в DevTools кожного відвідувача; publishable-ключ захищений RLS, URL і project id не секрети. Отже три змінні — PUBLIC, і сам по собі їхній коміт не вразливість; проблема в тому, що разом із ними в git лежить справжній ключ.
**Що це насправді (перевірено 2026-12-08, W0-01)**: значення цієї змінної — **GA4 Measurement ID** формату `G-XXXXXXXXXX` (12 символів), а не API-ключ конектора. Measurement ID публічний за задумом: він є в HTML кожної сторінки й потрібен клієнту для `gtag('config')`. Тому **ротація не потрібна**, справжнього секрету в git не було. Оманлива назва змінної — окремий дефект (DEBT-11): перейменувати в `VITE_GA_MEASUREMENT_ID`.
**Чому все одно прибираємо `.env` з git**: (а) назва провокує хибну тривогу; (б) будь-який майбутній секрет, доданий у цей файл, негайно стане публічним; (в) збірку неможливо відтворити з клону без документації.
**Кроки (порядок обов'язковий)**:
1. `.env`, `.env.local`, `.env.*.local` → `.gitignore` (шаблон не має зачіпати `.env.example`).
2. Створити `.env.example` із плейсхолдерами (`VITE_SUPABASE_URL=https://<project>.supabase.co`).
3. `git rm --cached .env` (файл лишається на диску) + коміт разом із `.gitignore` і `.env.example`.
4. Перевірити: `git ls-files | Select-String '^\.env$'` → порожньо; `git log --all -- .env` → історія ще містить значення (очікувано).
5. **Ротація не потрібна** для поточного вмісту: усі чотири значення публічні за задумом (див. вище). Якщо колись у `.env` з'явиться справжній секрет — ротація обов'язкова до будь-якого іншого кроку, і лише тоді має сенс `git filter-repo`.
6. Перевірити бандл: `Select-String -Path dist\assets\*.js -Pattern '<old-prefix>'` → 0 збігів; зробити новий deploy, щоб замінити закешований CDN-бандл (у `gh-pages` старий бандл теж містить ключ).
7. Аудит Supabase: RLS увімкнено на всіх таблицях (publishable-ключ публічний → RLS єдиний захист); `service_role` ніколи не в репо/бандлі/тестах.
8. Записати `SEC_S1_REMEDIATED` у `events`: дата, `old_key_fingerprint` (hash, не значення), автор ротації.
**Рішення власника**: (a) чи переписувати історію (`git filter-repo`) — наслідки: force-push у `main`, інвалідація всіх клонів/worktree, неможливо після ввімкнення ruleset без bypass; рекомендація — ротація як основна міра, переписування лише за вимогою політики і **до** W6; (b) хто й коли ротує ключ; (c) чи потрібен `service_role` для локальних інтеграційних тестів (окреме сховище + ADR); (d) чи потрібен connector key у клієнтському коді взагалі (якщо ні — ризик зникає).

## 6. Branch protection і rulesets

Ruleset `main-protection`, target `refs/heads/main`, enforcement **Active**:

| Параметр | Значення | Обґрунтування |
|---|---|---|
| Require a pull request | **on** | §14: єдиний шлях у `main` |
| Required approvals | **0 (v1)** → **1 (W6)** | соло-власник не апрувить власний PR; з W6 апрув дає App як окремий ідентифікатор |
| Dismiss stale approvals | on | новий SHA = нова перевірка (§15) |
| Require status checks | **on** | ADR-013 |
| Required checks | `prd/typecheck`, `prd/lint`, `prd/build`, `prd/routes`, `prd/secrets` | локальний runner (ADR-002) |
| Require branches up to date (`strict`) | **off** | §15 забороняє примусове постійне оновлення; актуальність дає батчинг |
| Conversation resolution | on | блокує «забуте» зауваження |
| Code Owners review | off | немає CODEOWNERS (кандидат W6) |
| Linear history | **off** | ADR-001: `--no-ff` зберігає ancestry |
| Signed commits | off (v1) | немає ключів; кандидат W6+ |
| Block force pushes | **on** | проти `reset main` |
| Block deletions | **on** | — |
| `enforce_admins` | **false** | аварійний bypass власника **з журналюванням** (§9) |
| Bypass list | лише `Repository admin` | App і агенти — ніколи |

Додатково ruleset `gh-pages-protect`: block deletions + force pushes; push — Deployment Controller (App) і власник.
**Порядок впровадження (щоб не заблокувати hotfix)**: (1) W0 — `.env` виведено, `prd/secrets` зеленіє, lint зелений (W0-02), інакше `prd/lint` не можна робити required; (2) W1 — `prd` публікує 5 статусів, вони **не required** ≥ 1 тиждень / 10 зелених прогонів; (3) увімкнути блок force-push і видалення `main` (закриває найгірший сценарій); (4) W2 — додати require-PR + required checks; hotfix-шлях = `hotfix/*` + PR із `train-priority` → P0 (§18); (5) W6 — App, approvals=1, PAT відкликано; (6) після кожного кроку — тестовий PR і перевірка, що аварійний bypass працює й лишає слід; (7) відкат кроку = зменшення строгості, ніколи не вимкнення ruleset цілком.

## 7. Виконання недовіреного коду (§57)

PR впливає на: `package.json` (`scripts`, `dependencies`), lock-файли, `eslint.config.js`, `vite.config.ts`, `tsconfig*`, `postcss`/`tailwind` config, `scripts/**`, `supabase/migrations/**`, `.gitignore`, назви файлів — і на **текст** PR (опис, коментарі, README), який агент читає як контекст (A3).
Правила: (1) `prd` виконує **лише** команди з allowlist `required_checks` (ADR-013), масивами аргументів, `shell:false`; `npm run <довільний>` заборонено. (2) `npm run build` виконує код PR (`vite.config`, плагіни) → sensitive path: PR зі зміною будь-якого файлу зі списку вище отримує `SENSITIVE_DIFF` і `hold-pr` до підтвердження власником, перевірки не стартують. (3) Залежності — `npm ci --ignore-scripts`; `postinstall`/`preinstall` із PR не виконуються. (4) У тестове оточення передаються **лише** `VITE_*` (public-by-design); ніколи `PRD_*`, `service_role`, ключ App. (5) Команда з тексту PR ніколи не виконується; текст PR — дані, не керуючий протокол (§28).
**Ізоляція і її межі**: є Job Object (`runhost`, ADR-005) з `KILL_ON_JOB_CLOSE`, унікальні temp-каталоги й порти, окремі логи, звільнення слоту лише після підтвердженого завершення дерева, env-allowlist. **Немає** файлової/мережевої пісочниці: процес працює під тим самим Windows-користувачем і технічно може читати `%USERPROFILE%` — залишковий ризик, що знижується (не усувається) allowlist-командами, sensitive-path gate і відсутністю секретів. Повне усунення = окремий Windows-акаунт із deny-ACL на профіль власника (кандидат W6+, окремий ADR). Self-hosted Actions runner **не встановлюється** (ADR-002); якщо колись — repo-scoped, ніколи `pull_request_target`, лише `workflow_dispatch` із довірених гілок.

## 8. Локальне зміцнення сервісу

1. **Bind**: лише `127.0.0.1:4780`; `0.0.0.0` заборонено; явне правило firewall «deny inbound TCP 4780» (усі профілі).
2. **Автентифікація**: `PRD_API_TOKEN = crypto.randomBytes(32)` при **кожному** старті → `state\api-token` (ACL лише власник); усі ендпоінти, крім `GET /healthz` (`{"ok":true}`), вимагають `Authorization: Bearer`, порівняння `timingSafeEqual`.
3. **CSRF/origin**: `POST` лише `application/json`; `Origin`/`Referer` поза allowlist (`http://127.0.0.1:4780`, `http://localhost:4780`) і `Sec-Fetch-Site: cross-site|same-site` → `403`.
4. **ФС**: `icacls <dir> /inheritance:r /grant:r "$env:USERNAME:(OI)(CI)F"` для `state`, `logs`, `artifacts`, `worktrees`; жодних `Users`/`Everyone`; сервіс не читає поза своїми коренями.
5. **Без shell-інтерполяції**: тільки `spawn(cmd, args[], { shell:false })`; `exec` із шаблонними рядками заборонено; метасимволи (`&&`, `|`, `>`, `$(`, backtick) → `400 INVALID_COMMAND`.
6. **Path traversal**: `fs.realpath(path.resolve(root,p))` ПОВИНЕН починатися з `root + path.sep`; ID — `^[A-Za-z0-9._-]{1,64}$`; worktree-ID лише з реєстру, ніколи «сирий» шлях із запиту.
7. **Один інстанс**: exclusive lock `state\prd.lock` → другий екземпляр `E_ALREADY_RUNNING` (§60 п.12). **Ліміти**: тіло ≤ 1 MiB, таймаут 30 с, `POST /control/*` ≤ 5/с.

## 9. Аудит

`events` (append-only): `event_id`, `ts`, `actor_kind` (`agent|prd|lts|deploy|owner|system`), `actor_id`, `action`, `target_kind`+`target_id`, `before_sha`, `after_sha`, `result` (`ok|denied|error`), `reason_code`, `correlation_id`, `prev_hash`, `hash`.
**Tamper-evidence**: `hash = sha256(prev_hash || canonical_json(row))`; добовий якір `state\audit\anchor-YYYYMMDD.json`; перевірка `prd status --audit --verify`; розрив ланцюга = `AUDIT_TAMPER`. `prd` не має SQL-прав `UPDATE`/`DELETE` на `events` (тригери відхиляють).
**Retention**: `events` 13 міс (агрегати безстроково), логи сервісу 30 діб, job-логи 14 діб, `deployments`/`releases`/`pr_transitions` безстроково.
**Огляд bypass**: щотижня `prd status --audit --since 7d` → рядки `actor_kind=owner` + `action=bypass`, кожен мусить мати інцидент; додатково GitHub Security log (user settings) фільтр `git.push` по `main`; push поза `prd` = `UNAUTHORIZED_MAIN_WRITE` (§2.2).

## 10. Чекліст приймання (§56–57, §73)

| ID | Перевірка | Критерій |
|---|---|---|
| SEC-T01 | Агент не пушить у `main` (§14) | ruleset блокує; bypass зафіксовано в журналі (W6); v1 — `reconcile` фіксує спробу |
| SEC-T02 | Агент не робить merge/deploy (§14) | `403` від API, `events.result=denied` |
| SEC-T03 | Секретів немає в git (§56) | `git ls-files` без `.env`; `prd/secrets` зелений |
| SEC-T04 | Секретів немає в логах (§56) | `test:redaction` = 0 входжень |
| SEC-T05 | Тест не бачить прод-секретів (§57) | `Get-ChildItem Env:` без `PRD_*`/`service_role` |
| SEC-T06 | Лише loopback (§57) | `Get-NetTCPConnection -LocalPort 4780` → `127.0.0.1` |
| SEC-T07 | API без токена → 401 | `Invoke-RestMethod` без header → `401` |
| SEC-T08 | Cross-origin POST → 403 | `Origin: https://evil.example` |
| SEC-T09 | Path traversal → 400 | `worktree-inspect ..\..\Windows` |
| SEC-T10 | Довільна команда → 400 | `test-submit` з `&&`/`rm -rf` |
| SEC-T11 | `npm ci` без `postinstall` | фікстура не створює маркер-файл |
| SEC-T12 | Sensitive-diff блокує автотест | PR зі зміною `package.json` → `SENSITIVE_DIFF` + `hold-pr` |
| SEC-T13 | Ланцюг аудиту цілісний | `prd status --audit --verify` → `OK`, 0 розривів |
| SEC-T14 | Bypass власника лишає слід | ручний push → `events.actor_kind=owner` + алерт |
| SEC-T15 | App має лише дозволені права | `gh api /app` → 5 дозволів, без `actions`/`administration` |
| SEC-T16 | Ключ App поза репо й у DPAPI | `*.pem` не в `git ls-files`; файл шифрований |
| SEC-T17 | SEC-S1 закрито | `.env` не в git, ключ ротовано, старий fingerprint мертвий |

## 11. Інвентар секретів

| Назва | Клас | Де живе | Хто ротує / тригер |
|---|---|---|---|
| `VITE_SUPABASE_URL`, `VITE_SUPABASE_PROJECT_ID` | PUBLIC | `.env` локально, історія git | власник / зміна проєкту |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | PUBLIC (RLS) | `.env` локально | власник / ротація ключів, зміна RLS |
| `VITE_LOVABLE_CONNECTOR_GOOGLE_ANALYTICS_API_KEY` | SECRET-BUT-BUNDLED → **ROTATE** | `.env`/`.env.local` локально + історія git | власник / **зараз** (SEC-S1), далі 90 діб |
| Supabase `service_role` | CRITICAL | поза репо, ніколи в тестах | власник / підозра на витік |
| `PRD_GITHUB_TOKEN` (owner PAT) | CRITICAL | env User, keyring `gh` | власник / W6 (App), 90 діб, інцидент |
| GitHub App private key | CRITICAL | DPAPI `infra/state/github-app/` | власник / 90 діб, інцидент, зміна installation |
| `PRD_API_TOKEN` (локальний) | LOCAL-SECRET | `state\api-token` | `prd` / кожен старт |
| Windows DPAPI master key | OS-managed | профіль Windows | ОС / ротація профілю |

Правило: секрет класу CRITICAL, що з'явився в логах/PR/артефакті, вважається скомпрометованим і ротується **негайно**, незалежно від «реальної» експозиції.

## 12. Ланцюг постачання й залежності (W0-10)

**Факт (аудит 2026-12-08, гілка `main`):** Dependabot показував 95 алертів (1 critical, 47 high, 41 medium, 6 low); `npm audit` на тій самій базі — 38 вразливостей (4 critical, 18 high, 12 moderate, 4 low), з них 18 у prod-шляху.

**Стан після W0-10 (сумісні оновлення, без мажорних апгрейдів):** 20 вразливостей (2 critical, 3 high, 15 moderate), prod-шлях — 7 (2 high, 5 moderate). `cross-spawn` (критична command injection) усунена.

**Залишок і чому він не закритий зараз:** `vitest` + `tinypool` (critical) — лише dev-інструменти, не потрапляють у бандл; `vite` (high) — dev-сервер; `zod` (high, прямий) і `react-router` (high, транзитивний) — вимагають мажорних апгрейдів (zod 4, react-router 7, vite 6/7) з реальним ризиком регресій. За політикою §12 п.3 такі зміни робляться окремою задачею з прогоном build+smoke: **W2-08**.

| Клас | Приклади | Де живе | Ризик |
|---|---|---|---|
| CRITICAL | `cross-spawn` — command injection при запуску `.bat`/`.cmd` на Windows | transitive (build-інструменти) | виконання коду на машині власника під час збірки |
| HIGH, у клієнтському бандлі | `@remix-run/router` / `react-router-dom` — XSS via open redirects; `postcss` — path traversal при автозавантаженні source map; `lodash` — code injection через `_.template`; `minimatch`, `picomatch`, `brace-expansion` — ReDoS | `dependencies` | вплив на відвідувачів сайту та на час збірки |
| HIGH, build-time | `tar`, `js-yaml`, `flatted` | `devDependencies` / transitive | компрометація під час встановлення/пакування |

**Політика:**
1. Розділяти «потрапляє в бандл» і «існує лише під час збірки». Для першого — виправляти завжди; для другого — виправляти за наявності безпечного оновлення, інакше фіксувати виняток із обґрунтуванням.
2. `react-router-dom` — прямий рантайм-пакет: XSS-алерт обов'язковий до усунення (W0-10), навіть якщо експлуатація малоймовірна.
3. Жодного `npm audit fix --force`, що змінює мажорні версії без регресійного прогону `build` + smoke-перевірок сайту.
4. `prd/audit` — необов'язкова перевірка (не блокує PR), але її результат пишеться в метрики; critical/high у рантайм-залежностях блокують реліз (W5).
5. Нова залежність у PR: обґрунтування, перевірка ліцензії, розміру й віку пакета; заборонено додавати пакет, що дублює наявну функціональність.
6. Виняток (accept-risk) оформлюється в цьому файлі з датою, причиною й умовою перегляду — мовчазне ігнорування алерту заборонене.

**Не є метою:** оновлення всіх 95 пакетів «щоб було нуль». Мета — нуль critical/high у тому, що реально виконується або постачається.
