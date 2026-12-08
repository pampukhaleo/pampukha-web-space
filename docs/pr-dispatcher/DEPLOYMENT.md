# DEPLOYMENT — Deployment Controller, релізні артефакти, послідовність, rollback

Статус: **нормативний** (специфікація W5, приймання — W6). Версія: 1.0. Дата: 2026-12-08.
Джерела: [MASTER-PLAN.md](./MASTER-PLAN.md) §2, §5, §30, §42–46, §47–50, §55, §57, §64;
[ARCHITECTURE.md](./ARCHITECTURE.md) §5–8; [DECISIONS.md](./DECISIONS.md) ADR-002, ADR-006, ADR-008, ADR-012, ADR-014;
[GAP-ANALYSIS.md](./GAP-ANALYSIS.md) PROD-5, PROD-7, PROD-8; [CI-PROVIDERS.md](./CI-PROVIDERS.md) §3, §7.
Нормативні слова: **ПОВИНЕН / ЗАБОРОНЕНО** = MUST / MUST NOT, **СЛІД** = SHOULD, **МОЖЕ** = MAY (RFC 2119).

Факти (перевірено 2026-12-08): Pages `build_type=legacy`, `source.branch=gh-pages`, `source.path=/`, `cname=leonforge.com`, `custom_404=true`, `https_enforced=true`, `status=built`. Гілка `gh-pages` містить `CNAME`, `404.html`, `.gitignore`; `dist/` **не містить** ні `CNAME`, ні `404.html` — контролер ЗОБОВ'ЯЗАНИЙ додавати їх під час публікації, інакше ламаються кастомний домен і 404-обробка.

## 1. Політика

**Д-1.** Існує рівно один Deployment Controller; конкуруючі production pipelines ЗАБОРОНЕНІ (§42).
**Д-2.** Максимум **1** одночасний deployment на оточення `production` (`max_concurrent_deployments_per_environment = 1`, §58).
**Д-3.** Розгортаються лише зміни, інтегровані в `main` і перевірені: `tests_passed = 1` для точного `sha` (§42).
**Д-4.** Агенти не мають прав деплою (§14, §56); єдиний виконавець — процес `prd` під deployment lock.
**Д-5.** Production НІКОЛИ не компілює й не тестує (§5, §43): на хост іде готовий артефакт, перевірки — лише зовнішні HTTP-запити з локальної машини (§44.9–10).
**Д-6.** Кожен deployment відтворюваний з артефакту: жодних `git pull` + `build` на цілі.
**Д-7.** `MERGED` і `DEPLOYED` — окремі стани (§46); невдача deployment не перевідкриває PR.
**Д-8.** Ручний `npm run deploy` (clean → `vite build` → `cp dist/index.html dist/404.html` → `gh-pages -d dist`) — **legacy**, вимикається лише за планом §10 і не раніше W5-green.

## 2. Модель артефакту

Артефакт — статичний `dist/`, запакований у **`release-<YYYYMMDDTHHmmssZ>-<sha7>.zip`** (напр. `release-20261208T144500Z-24728f0.zip`). Обрано `.zip`, бо хост — Windows без `zstd` у toolchain, а `Compress-Archive`/`bsdtar` наявні; `.tar.zst` — лише після встановлення `zstd` (рішення: owner, W5). Артефакт immutable: після запису `releases.checksum` файл ЗАБОРОНЕНО змінювати — лише новий `release_id`. Вміст: `dist/**` + `manifest.json` у корені. Збирання виконується локально як `TestJob(test_type='build', slots=1, timeout_s=build_timeout_s)` (W5-01, PROD-7), не «поза» планувальником.

```json
{
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "title": "prd release manifest v1", "type": "object", "additionalProperties": false,
  "required": ["schema_version", "release_id", "commit_sha", "tree_sha", "batch_id", "build_id", "created_at",
               "builder", "artifact", "files", "aggregate_sha256", "tests", "pages", "migrations"],
  "properties": {
    "schema_version": { "const": 1 },
    "release_id": { "type": "string", "pattern": "^rel-[0-9]{8}T[0-9]{6}Z-[0-9a-f]{7}$" },
    "commit_sha": { "type": "string", "pattern": "^[0-9a-f]{40}$" },
    "tree_sha": { "type": "string", "pattern": "^[0-9a-f]{40}$" },
    "batch_id": { "type": ["string", "null"], "pattern": "^batch-[0-9]{3}$" },
    "build_id": { "type": "string", "minLength": 1 },
    "created_at": { "type": "string", "format": "date-time" },
    "builder": { "type": "object", "additionalProperties": false,
      "required": ["node", "npm", "os", "lockfile_sha256", "config_hash", "env_hash", "build_command"],
      "properties": { "node": { "type": "string", "pattern": "^v26\\." }, "npm": { "type": "string" },
        "os": { "const": "win32" }, "lockfile_sha256": { "type": "string", "pattern": "^[0-9a-f]{64}$" },
        "config_hash": { "type": "string" }, "env_hash": { "type": "string" },
        "build_command": { "const": "npm run build" } } },
    "artifact": { "type": "object", "additionalProperties": false, "required": ["path", "format", "bytes", "sha256"],
      "properties": { "path": { "type": "string" }, "format": { "enum": ["zip", "tar.zst"] },
        "bytes": { "type": "integer", "minimum": 1 }, "sha256": { "type": "string", "pattern": "^[0-9a-f]{64}$" } } },
    "files": { "type": "array", "minItems": 1, "items": { "type": "object", "additionalProperties": false,
      "required": ["path", "bytes", "sha256"], "properties": { "path": { "type": "string" },
        "bytes": { "type": "integer" }, "sha256": { "type": "string", "pattern": "^[0-9a-f]{64}$" } } } },
    "aggregate_sha256": { "type": "string", "pattern": "^[0-9a-f]{64}$",
      "description": "sha256 від відсортованих за path рядків '<path>\\n<sha256>\\n'" },
    "tests": { "type": "array", "items": { "type": "object", "additionalProperties": false,
      "required": ["context", "job_id", "sha", "state", "finished_at"],
      "properties": { "context": { "type": "string" }, "job_id": { "type": "string" }, "sha": { "type": "string" },
        "state": { "enum": ["success", "failure", "error"] }, "finished_at": { "type": "string" } } } },
    "pages": { "type": "object", "additionalProperties": false, "required": ["cname", "custom_404", "source_branch"],
      "properties": { "cname": { "const": "leonforge.com" }, "custom_404": { "const": true },
        "source_branch": { "const": "gh-pages" } } },
    "migrations": { "type": "object", "additionalProperties": false, "required": ["files", "changed"],
      "properties": { "files": { "type": "array", "items": { "type": "string" } }, "changed": { "type": "boolean" } } }
  }
}
```

## 3. Реєстр релізів

```sql
CREATE TABLE releases (
  id                  TEXT PRIMARY KEY,            -- rel-20261208T144500Z-24728f0
  sha                 TEXT NOT NULL,               -- 40-hex merge SHA у main
  tree_sha            TEXT NOT NULL,               -- git rev-parse <sha>^{tree}
  batch_id            TEXT,                        -- batch-NNN | NULL для hotfix
  artifact_path       TEXT NOT NULL,               -- абсолютний шлях до .zip
  checksum            TEXT NOT NULL,               -- sha256 архіву
  tests_passed        INTEGER NOT NULL DEFAULT 0,  -- 1 лише якщо всі required = success на цьому sha
  created_at          TEXT NOT NULL,               -- ISO-8601 UTC
  deployed_at         TEXT,                        -- підтверджено на кроці 11
  environment         TEXT NOT NULL DEFAULT 'production',
  status              TEXT NOT NULL,               -- REGISTERED|VERIFIED|DEPLOYING|DEPLOYED|FAILED|ROLLED_BACK
  previous_release_id TEXT REFERENCES releases(id) -- ланцюг для rollback
);
CREATE UNIQUE INDEX releases_one_deployed_per_env ON releases(environment) WHERE status = 'DEPLOYED';
CREATE INDEX releases_sha_idx ON releases(sha);
```

Частковий унікальний індекс фізично забороняє два `DEPLOYED` на оточення (Д-2). Кожна спроба пише рядок у `deployments` (id, release_id, attempt, kind, started_at, finished_at, result, log_path, fencing).

## 4. Послідовність deployment (§44, 1:1)

1. **Підтверджений merge.** `git -C C:\it\leonforge\repo fetch origin`; `git rev-parse origin/main` = `merge_sha` батчу; для кожного члена батчу `git merge-base --is-ancestor <pr_head> <merge_sha>` (§22, §30).
2. **Зареєструвати release.** `INSERT INTO releases(... status='REGISTERED')` і **тут же зарезервувати 1 слот** під майбутній smoke-job: ADR-012 вимагає брати слоти до deployment lock, а §47 забороняє тримати лок під час очікування слоту. Немає слота — release чекає в черзі, лок не береться.
3. **Відповідність артефакту підсумковому main.** `git rev-parse <merge_sha>^{tree}` ПОВИНЕН дорівнювати `manifest.tree_sha`, а `manifest.commit_sha` = `merge_sha`. Розбіжність → `status='FAILED'`, `reason=ARTIFACT_TREE_MISMATCH`; артефакт ЗАБОРОНЕНО «підправляти» — потрібне локальне перезбирання й повторні перевірки (§43).
4. **Отримати deployment lock.** `INSERT INTO locks(key='deploy:production', owner=<prd>, fencing=<max+1>, ttl=900s)`. Порядок блокувань — ADR-012: repo+branch → batch → worktree → **slots → deployment environment** → адресні (`db-migrations`).
5. **Цілісність артефакту.** `Get-FileHash -Algorithm SHA256 <artifact>` = `releases.checksum`; після розпакування перевірити кожен `files[].sha256` і перерахувати `aggregate_sha256`. Розбіжність → `FAILED`, `reason=CHECKSUM_MISMATCH`, лок звільняється у `finally`.
6. **Передати артефакт (staging).** Розпакувати в `infra\state\releases\<id>\staging`, **додати `CNAME` = `leonforge.com`** і **`404.html`** (копія `index.html`, як у legacy-скрипті). Мережа ще не змінена.
7. **Безпечні міграції.** v1: автоматично жодних (§9). Якщо `manifest.migrations.changed = true` без підписаного `--migrations-ack <id>` → `FAILED`, `reason=MIGRATIONS_UNACKNOWLEDGED`.
8. **Розгорнути застосунок.** `git worktree add <wt> origin/gh-pages -B deploy/gh-pages-<id>`; `git rm -rf .`; скопіювати `staging/**`; `git add -A`; `git commit -m "release <sha7>"`; `git push origin HEAD:gh-pages` (**без** `--force`; відхилення → один `fetch`+повтор, далі `FAILED reason=PUSH_REJECTED`).
9. **Доступність зовнішнім запитом із локальної машини.** 9а: `gh api repos/{owner}/{repo}/pages/builds/latest --jq .status` до `built`, максимум 10×20 с; `errored` → `FAILED reason=PAGES_BUILD_ERROR`. 9б: `GET https://leonforge.com/` → 200 за ≤ 15 с.
10. **Зовнішні smoke checks із локальної машини** (§5) на зарезервованому слоті; будь-яка невдача → §7.
11. **Зафіксувати фактично розгорнутий SHA.** `UPDATE releases SET status='DEPLOYED', deployed_at=now()` лише після підтвердження fingerprint (§5, останній рядок): фактичний `assets/index-<hash>.js` у видачі = очікуваному з `manifest.files`.
12. **Зберегти результати.** Рядок `deployments` + `infra\state\logs\deploy\<release_id>\` (Pages-відповіді, HTTP-коди/заголовки/фрагменти тіла, smoke-JSON), retention ≥ 30 днів (§58).
13. **Звільнити deployment lock** у `finally` — завжди, лише за власним `fencing`-токеном.
14. **Продовжити обробку черги**: наступний release допускається після підтвердженого звільнення локу (§8).

> **LOCK / UNLOCK.** LOCK — крок 4 (`deploy:production`, fencing, TTL 900 с, heartbeat кожні 30 с). UNLOCK — крок 13. Кроки 5–12 ЗАБОРОНЕНО виконувати поза локом; ніхто інший не публікує в `gh-pages`, поки лок утримується. Прострочений лок МОЖЕ бути відібраний лише після підтвердження, що немає `deployments.result='IN_PROGRESS'` і живого `git push` (§48: спершу reconciliation).

## 5. Health checks і smoke checks

Smoke — це **тестові задачі** (`TestJob(test_type='smoke', slots=1, priority=1, timeout_s=180)`), тому вони підпорядковані глобальному ліміту 4 воркерів (§44, §61). Це не runner на production: лише HTTP-клієнт на локальній машині (§5, §57).

```powershell
$base = 'https://leonforge.com'; $sha7 = '24728f0'
foreach ($p in '/', '/uk/', '/en/', '/pl/', '/sitemap.xml', '/robots.txt', "/assets/index-CQQFqpMq.js?v=$sha7") {
  $r = Invoke-WebRequest -Uri "$base$p" -Method Get -TimeoutSec 15 -MaximumRedirection 3 -UseBasicParsing
  "$p -> $($r.StatusCode) $($r.Headers['Content-Type']) $($r.RawContentLength)"
}
```

| Шлях | Очікування (маркери) | Джерело факту |
|---|---|---|
| `/` | 200, `text/html`, `<html lang="en"`, посилання `assets/index-<hash>.js` | `dist/index.html` |
| `/uk/`, `/en/`, `/pl/` | 200, `lang="uk"` / `"en"` / `"pl"` | `dist/uk/index.html`, `dist/en/index.html`, `dist/pl/index.html` |
| `/sitemap.xml` | 200, `<urlset`, `https://leonforge.com/uk` | `dist/sitemap.xml` |
| `/robots.txt` | 200, `Sitemap: https://leonforge.com/sitemap.xml` | `dist/robots.txt` |
| `/assets/index-<hash>.js?v=<sha7>` | 200, `RawContentLength > 0`, hash = manifest | content-hash Vite |

Таймаути/повтори: 15 с на запит, 3 спроби з backoff 5/15/45 с, сумарний бюджет 180 с. **Невдача** = не-200 після повторів; відсутній маркер; `assets/index-<hash>.js` ≠ очікуваному (розгорнуто не той артефакт); TLS-помилка; редірект на не-`leonforge.com`/не-https; `404` на `/` (Pages ще не зібрався). `Content-Length`/`ETag` пишуться в діагностику, але критерієм не є.

## 6. Rollback

Rollback = повторна публікація попереднього перевіреного артефакту **без перезбирання** (Д-6, §45): `prd rollback-release --to <release_id> --reason <code>` (§55). (1) узяти `previous_release_id` останнього `DEPLOYED`, перевірити наявність артефакту і `checksum`; (2) взяти `deploy:production` лок (кроки 4→13); (3) повторити кроки 5–10 для цільового артефакту; (4) підтвердити fingerprint; (5) записати `deployments.kind='rollback'`, поточний → `ROLLED_BACK`, цільовий → `DEPLOYED`; (6) звіт оркестратору. Rollback на `sha`, що не є предком поточного `main`, ЗАБОРОНЕНО (крім `--allow-non-ancestor` з рішенням власника).

**Міграції.** Автоматичний rollback необоротних Supabase-міграцій ЗАБОРОНЕНО (§46): відкат коду при зміненій схемі може втратити дані. Якщо між цільовим і поточним релізом застосовувалися міграції → `status='ROLLBACK_BLOCKED'`, потрібне рішення власника (owner, W5) і адресний лок `db-migrations`; перевага — forward-fix, не відкат схеми.

## 7. Обробка помилок (§46)

1. Зупинити просування наступних releases: `prd pause-deployments`, `status='FAILED'`; черга не стартує до `resume-deployments`.
2. Зафіксувати `FAILED` окремим рядком `deployments` (причина, `fencing`, час) — не «тихий» повтор.
3. Зберегти діагностику: логи кроків, HTTP-траси (код, заголовки, фрагмент тіла ≤ 8 КБ), `pages/builds/latest`.
4. Виконати безпечний rollback (§6), якщо production фактично зламаний; якщо стан невідомий — спершу reconciliation (§48).
5. Перевірити відновлення попередньої версії тим самим набором §5.
6. Створити окрему задачу на виправлення (подія оркестратору у форматі §28) з посиланням на діагностику; повідомити оркестратора й власника.
7. **Ніколи** не робити `force push`/`reset main` (§46).

## 8. Черга релізів (§45)

Один merged batch = один release; поки release деплоїться, наступні очікують (FIFO за `deploy_seq`). Deployment старішої версії після успішного новішого ЗАБОРОНЕНО, крім явного `rollback-release`. Об'єднання очікуваних релізів МОЖЕ бути дозволене лише за доведення: усі `sha` очікуваних релізів — предки `sha` артефакту, набори міграцій сумісні, smoke виконано повторно. Виконуваний deployment НІКОЛИ не переривається заради нового PR. Порядок забезпечується локом і монотонним `deploy_seq`, а не «чесністю» викликача.

## 9. Supabase-міграції

У репозиторії 2 файли: `20250714214546-…` і `20250714215736-…` (`supabase/migrations/`). Supabase — зовнішній проєкт; статичний deploy їх не застосовує. **Локальна валідація:** (1) SQL-гейт — відмова на `DROP TABLE|DROP COLUMN|TRUNCATE|ALTER TYPE|RENAME` без позначки `-- destructive`; (2) `npx supabase migration list` — CLI є в `devDependencies` (`supabase ^2.20.12`), глобально **не** встановлено, а `supabase start` (потрібен Docker) НЕ підтверджено → перевірити у W5-06; (3) порівняти набір файлів у артефакті з очікуваним. **Автоматично (v1): нічого** — контролер не має prod-креденшелів (§56). **Вручну (owner):** усі застосування під адресним локом `db-migrations` (ADR-012) після `--migrations-ack`. Адитивні зміни МОЖУТЬ бути автоматизовані пізніше окремим ADR. Контролер ЗОБОВ'ЯЗАНИЙ блокувати deploy, якщо `migrations.changed = true` без ack (крок 7).

## 10. Cut-over з ручного `npm run deploy`

1. **Shadow (W5):** `deploy_mode=shadow` — артефакти, перевірки й manifest генеруються, публікації немає; ≥ 10 релізів порівняно з фактичним `gh-pages` (0 розбіжностей SHA/fingerprint), ADR-009.
2. **Dual-run ЗАБОРОНЕНО:** одночасно `npm run deploy` і контролер не працюють ніколи; обидва шляхи беруть той самий `deploy:production` лок, ручний запуск під час роботи контролера = інцидент.
3. **Owner approval gate:** перші 3 реальні деплої з `--owner-approval`, рішення фіксується в `events`.
4. **Точка вимкнення старого шляху** (лише після W5-green): `npm pkg set scripts.deploy:legacy="npm run clean && vite build && cp dist/index.html dist/404.html && gh-pages -d dist"` і `npm pkg set scripts.deploy="node -e \"console.error('[prd] manual deploy disabled; use prd deploy');process.exit(1)\""`; коміт у `main` через звичайний PR. Відкат: `npm pkg delete scripts.deploy:legacy` + відновлення рядка.
5. До W5-green `npm run deploy` **працює**; жодних змін у `package.json` раніше не вноситься.

## 11. Приймання §64 (W5-08; канонічні ID — TEST-PLAN.md §4)

| # | Критерій §64 | Test ID | Доказ |
|---|---|---|---|
| 1 | Успішне локальне складання | A64-01 | `test_jobs` build = success, manifest валідний за схемою |
| 2 | Deployment перевіреного артефакту | A64-02 | `releases.tests_passed = 1`, checksum збігається |
| 3 | Відсутність складання на production | A64-03 | у кроці 8 немає `npm`/`vite`, лише `git`-операції |
| 4 | Відсутність тестових runner-ів на production | A64-04 | smoke = локальний HTTP-клієнт, 1 слот |
| 5 | Послідовність deployment | A64-05 | два одночасні `deploy` → другий чекає лок |
| 6 | Помилка deployment | A64-06 | ін'єкція `PUSH_REJECTED` → `FAILED` + пауза черги |
| 7 | Безпечний rollback | A64-07 | rollback без перезбирання, fingerprint = цільовий |
| 8 | Перевірка фактично розгорнутої версії | A64-08 | fingerprint `assets/index-<hash>.js` = manifest |
| 9 | Перезапуск контролера | A64-09 | §50: `DEPLOYING` → reconciliation без повторної публікації |
| 10 | Запобігання повторному deployment | A64-10 | повторний `deploy` того самого release → no-op |
| 11 | Коректна обробка міграцій | A64-11 | `migrations.changed` без ack → `FAILED`; лок `db-migrations` |

## 12. Змінні середовища та секрети контролера (лише імена)

| Ім'я | Призначення |
|---|---|
| `PRD_GITHUB_TOKEN` | v1 PAT (ADR-006), лише процес `prd` |
| `PRD_GITHUB_APP_ID`, `PRD_GITHUB_INSTALLATION_ID`, `PRD_GITHUB_APP_PRIVATE_KEY_PATH` | W6 GitHub App |
| `PRD_REPO_OWNER`, `PRD_REPO_NAME`, `PRD_DEFAULT_BRANCH` | `pampukhaleo` / `pampukha-web-space` / `main` |
| `PRD_DEPLOY_ENV`, `PRD_DEPLOY_MODE` | `production` / `shadow` або `live` |
| `PRD_ARTIFACT_ROOT`, `PRD_DEPLOY_WORKTREE_ROOT` | `infra\state\releases`, `worktrees\_deploy` |
| `PRD_PAGES_DOMAIN`, `PRD_SMOKE_BASE_URL` | `leonforge.com`, `https://leonforge.com` |
| `PRD_DB_PATH`, `PRD_LOG_ROOT` | `infra\state\prd.db`, `infra\state\logs` |
| `PRD_OWNER_APPROVAL` | гейт перших 3 деплоїв |

Ніколи не передаються контролеру: `SUPABASE_ACCESS_TOKEN`, `SUPABASE_DB_PASSWORD`, `SUPABASE_SERVICE_ROLE_KEY` (лише owner, §56). Значення не документуються й не логуються; маскування — у `github`-клієнті.

## 13. Відкриті питання

1. **Формат архіву** `.zip` (обрано) vs `.tar.zst` — залежить від появи `zstd`. Рішення: owner, W5.
2. **Supabase CLI/Docker** для локальної валідації міграцій: `npx supabase` присутній як devDependency, `supabase start` не перевірено. Рішення: owner, W5-06 (блокує A64-11).
3. **Вікно Pages legacy build** (`building→built`) не виміряне → таймаут кроку 9а може бути збільшений до 10 хв. Рішення: owner, W5.
