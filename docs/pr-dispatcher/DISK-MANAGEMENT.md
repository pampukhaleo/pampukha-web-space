# DISK-MANAGEMENT — політика дискового простору

Статус: **нормативний**. Версія 1.0. Дата: 2026-12-08. ПОВИНЕН / НЕ ПОВИНЕН / МОЖЕ — за RFC 2119.
Джерело: [MASTER-PLAN.md](./MASTER-PLAN.md) §41 (політика), §52 (моніторинг), §54 (метрики «обсяг звільненого простору»), §58 (пороги), §62.18 (нестача диска). Пов'язане: [WORKTREE-LIFECYCLE.md](./WORKTREE-LIFECYCLE.md) §4.7 (ціна `node_modules`), §7 (предикат видалення).
Факт середовища: `C:\` NTFS, станом на 2026-12-08 вільно **38.9 GB із 464.7 GB** (`Get-PSDrive C`), тобто запас над порогом попередження — лише 8.9 GB.

## 1. Область політики

Керовані ресурси, за які відповідає сервіс (жоден з них не видаляється без запису в аудит):

| Ресурс | Розташування | Регенеровуваність | Політика |
|---|---|---|---|
| Worktree | `C:\it\leonforge\worktrees\wt-*` | часткова (git + контекст) | лише за предикатом WT §7 |
| `node_modules` | `<wt>\node_modules` | так (`npm ci`) | видаляється разом із worktree або окремо |
| `dist/`, prerender-вихід | `<wt>\dist` | так (`npm run build`) | 30 днів / останні 10 релізів |
| npm/pnpm кеш | `%LOCALAPPDATA%\npm-cache` | так | GC через `npm cache verify` |
| Браузерні бінарники | `%LOCALAPPDATA%\ms-playwright`, puppeteer cache | так (завантаження) | спільні, не видаляються автоматично |
| Playwright artifacts | `<wt>\test-results`, `<wt>\playwright-report` | ні (докази) | 7 днів трейсів |
| Скріншоти | `<repo>\docs\*.png`, `<wt>\docs\screenshots` | ні (контент) | 30 днів, лише власник |
| Тестові логи | `C:\it\leonforge\infra\state\logs\*` | ні | 14 днів |
| Тимчасові БД/контейнери | `infra\tmp\db-*`, docker (якщо з'явиться) | так | прибираються після job |
| Архіви видалених worktree | `infra\state\archive\wt-*` | ні | 7 днів |

1.1. Поза політикою й НІКОЛИ не видаляються сервісом: `C:\it\leonforge\repo` (некерована головна копія, ADR-007), `C:\it\leonforge\manual\*`, профіль DSH (`%USERPROFILE%\.dsh\*` — історія чатів), `%USERPROFILE%\Documents`, `Pictures`.

## 2. Бюджетна модель

| Рівень | Умова (вільно на тому, де `worktree_root`) | Конфіг §58 | Дія |
|---|---|---|---|
| OK | ≥ 30 GB | `disk_warning_free_gb = 30` | планове прибирання за розкладом |
| WARNING | < 30 GB | те саме | позачерговий безпечний sweep (§5) |
| CRITICAL | < 15 GB | `disk_critical_free_gb = 15` | пауза важких job + sweep + ескалація |
| BUILD_BLOCK | вільно − очікуваний обсяг < 8 GB | `disk_min_free_during_build_gb` | відмова старту job (`INSUFFICIENT_DISK`) |

2.1. Адаптація до фактичного диска: `warning = max(30, ceil(total_gb × 0.05))`, `critical = max(15, ceil(total_gb × 0.02))`. Для 464.7 GB це 30 і 15 GB (пропорції не активуються до дисків > 600 GB), тому менші диски поріг не послаблюють, а більші — підвищують.
2.2. Сервіс читає вільне місце без сторонніх бінарників: `import { statfsSync } from 'node:fs'` → `bavail * bsize / 1024**3`. Використовується `bavail` (доступно непривілейованому користувачу), а не `bfree`. Fallback для діагностики: `Get-CimInstance Win32_LogicalDisk -Filter "DeviceID='C:'" | Select-Object Size,FreeSpace`.
2.3. Ручний замір для звірки: `Get-PSDrive C | Select-Object @{n='FreeGB';e={[math]::Round($_.Free/1GB,1)}}`; розбіжність із `statfs` > 2% ⇒ інцидент конфігурації (тест `DSK-01`). Перевірено на цій машині 2026-12-08: `statfsSync('C:')` = 38.9 GB вільно / 464.7 GB усього — збігається з `Get-PSDrive`.
2.4. Пороги застосовуються до диска, на якому реально лежить `worktree_root`, а не до `C:\` за замовчуванням; шлях береться з `global.toml`.

## 3. Що безпечно видаляти, а що — нікому

**Allowlist (регенеровуване; автоочищення дозволене за політикою й retention):**

| Шаблон | Умова | Чим відновлюється |
|---|---|---|
| `<wt>\node_modules` | worktree у `MERGED_IDLE`/`REUSABLE`/`CLEANUP_PENDING` | `npm ci` |
| `<wt>\dist`, `<wt>\dist-*` | worktree неактивний ≥ 30 днів або не останній реліз | `npm run build` |
| `<wt>\node_modules\.vite`, `<wt>\.cache`, `coverage` | завжди (кеш) | повторний запуск |
| `<wt>\test-results`, `<wt>\playwright-report` | старші за 7 днів | повторний прогін |
| `infra\state\logs\*.log` | старші за 14 днів | не потрібні |
| `infra\tmp\*` | старші за 24 год і не належать активному job | створюються наново |
| `%LOCALAPPDATA%\npm-cache\_cacache` | GC за віком/цілісністю | повторне завантаження |
| `infra\state\archive\wt-*` | старші за 7 днів | архів не потрібен |

**Denylist (НІКОЛИ автоматично; спроба = `CLEANUP_BLOCKED` + інцидент):**

| Об'єкт | Причина |
|---|---|
| Будь-який шлях поза `worktrees\`, `infra\state\`, `infra\tmp\` | вихід за межі мандата |
| `C:\it\leonforge\repo` і його `.git`, `dist`, `node_modules` | некерована копія власника (ADR-007) |
| Незакомічені зміни, untracked, ignored поза allowlist у worktree | дані користувача (WT §7.7–7.9) |
| `.env`, `.env.local`, `*.key`, `*.pem`, локальні конфіги з реальними ключами | секрети, не відновлювані |
| Скріншоти, документи, `%USERPROFILE%\Pictures`, `Documents` | контент власника |
| `%USERPROFILE%\.dsh\*` (сесії, історія чатів) | історія розмов = дані користувача |
| Дані Supabase local (`supabase\.temp`, том `supabase_db_*`) | не доведено одноразовість |
| `%LOCALAPPDATA%\ms-playwright`, puppeteer cache | спільні для всіх worktree; лише `npx playwright uninstall` за рішенням власника |
| Docker volumes, `docker system prune -a --volumes` | заборонено (§41) |

3.1. `.gitignore` НЕ є дозволом на видалення (§37): allowlist визначається цим документом, а не репозиторієм.

## 4. Retention за замовчуванням

| Клас | Термін | Примітка |
|---|---|---|
| Тестові логи | 14 днів | `log_retention_days = 14` |
| Build artifacts / релізи | 30 днів або останні 10 релізів (що довше) | `artifact_retention` |
| Playwright traces/videos | 7 днів | докази падінь лишаються в PR |
| Скріншоти | 30 днів | автоматично не видаляються без `--apply` |
| Архіви видалених worktree | 7 днів | потрібні для `worktree-restore` |
| `node_modules` неактивного worktree | 24 год після `MERGED_IDLE` | окремо від видалення каталогу |
| Записи `disk_samples` | 90 днів | історія для тренду |

## 5. Аварійні процедури (нумеровані алгоритми)

**5A. WARNING (< 30 GB): позачерговий безпечний sweep.** Порядок — від найбільшого виграшу з найменшим ризиком; кожен крок пише `bytes_freed` в аудит.

1. Переміряти: `statfs` + `worktrees.size_bytes`; зафіксувати `disk_sample(kind='warning_sweep', free_gb)`.
2. Прибрати осиротілі `infra\tmp\*` (старші 24 год, без активного job).
3. Прибрати логи старші 14 днів: `Get-ChildItem C:\it\leonforge\infra\state\logs\*.log | Where LastWriteTime -lt (Get-Date).AddDays(-14) | Remove-Item`.
4. Прибрати `test-results`/`playwright-report` старші 7 днів у неактивних worktree.
5. Прибрати `dist/` неактивних worktree старший 30 днів (регенерується build-ом).
6. `npm cache verify` (GC кешу без `--force`, без видалення чинних записів).
7. Прибрати `node_modules` worktree у `MERGED_IDLE`/`REUSABLE` (прискорює наступний крок і безпечне: `npm ci` відновлює).
8. Запустити `prd worktree-cleanup --apply` — лише за предикатом WT §7 (це найбільший виграш, але й найдорожчий ризик, тому останнім).
9. Переміряти; якщо < 30 GB — повторити один раз, далі ескалація власнику з top-10 звітом (§7).
10. Записати підсумок: `bytes_freed_total`, `steps`, `blocked[]` у метрики (§9).

**5B. CRITICAL (< 15 GB): відновлення.** Дані користувача не видаляються навіть тут (§41).

1. `prd pause --reason disk_critical`: зупинити прийом нових важких job (build/e2e), уже запущені — не вбивати.
2. Відхиляти нові worktree-запити (`INSUFFICIENT_DISK`).
3. Виконати 5A кроки 2–7 негайно, без розкладу.
4. Додатково: видалити `node_modules` **усіх** неактивних worktree (не лише `MERGED_IDLE`) і всі `dist/` неактивних.
5. Запустити `prd worktree-cleanup --apply` (лише предикат WT §7; TTL НЕ скорочується — це заборонено).
6. Переміряти. Якщо ≥ 15 GB — зняти паузу, зафіксувати інцидент, повідомити власника інформаційно.
7. Якщо < 15 GB — `prd worktree-list --json` + top-10, позначити найбільші worktree як `CLEANUP_BLOCKED` із причинами, **повідомити власника** (§41: «повідомити, якщо не усунено») і залишити паузу важких job.
8. Якщо < 5 GB — додатково заборонити будь-які build (лише read-only перевірки), ескалація P0 власнику; жодних `--force`-видалень і жодного видалення даних користувача.
9. Після усунення — `prd reconcile` і запис `incident` з фактичним `bytes_freed`.

## 6. Спільні кеші

| Можна ділити | Не можна ділити ніколи |
|---|---|
| npm/pnpm store (`%LOCALAPPDATA%\npm-cache`) — read-mostly, цілісність через cacache | `node_modules` між одночасно активними агентами (мутація, postinstall) |
| Playwright/puppeteer бінарники браузерів (read-only для job) | `dist/`, `build/`, будь-який output-каталог (заборона §41) |
| SQLite-схема міграцій (спільний файл, один writer) | Тестові БД (кожен job — власна, §10 MASTER-PLAN) |
| Кеш результатів перевірок за `(sha,tree,config,deps_lock,env)` | Діапазони портів і тимчасові каталоги job |
| Docker-образи базові (pull-once) | Docker volumes з даними, `supabase_db_*` |

6.1. Спільний кеш ПОВИНЕН бути read-only для job; будь-який запис — лише через сервіс і лише для свого ключа (§41: безпечні спільні кеші).

## 7. Облік простору

7.1. Замір каталогу — стабільний метод (не `Get-ChildItem -Recurse | Measure-Object -Sum`: падає на шляхах > 260, на відмовах доступу, зациклюється на reparse points і подвійно рахує hardlink-и):
```powershell
robocopy "C:\it\leonforge\worktrees\wt-a3-T142-8f2k" NULL /L /S /NJH /BYTES /FP /NC /NDL /XJ /R:0 /W:0 |
  Select-String 'Bytes :'   # рядок «Bytes :  total  copied  skipped  ...» — беремо total
```
7.2. Fallback (коли robocopy недоступний): `Get-ChildItem -LiteralPath "\\?\C:\it\leonforge\worktrees\wt-…" -Force -Recurse -File -ErrorAction SilentlyContinue | Measure-Object -Sum Length` — префікс `\\?\` обов'язковий, `-XJ`-еквівалент = пропуск reparse points.
7.3. Значення пишеться в `worktrees.size_bytes` (+ `size_measured_at`) не частіше ніж раз на 6 год і завжди перед cleanup-рішенням.
7.4. Історія: `disk_samples(id, at, target, kind, bytes, free_gb, source)`; зберігається 90 днів; тренд — середнє за 7 днів проти попередніх 7.
7.5. Звіт top-10: `prd disk-report --top 10 --json` → worktree, розмір, `node_modules`, `dist`, артефакти, агент, PR, TTL, причина блокування (§53).
7.6. Атрибуція: розмір відноситься до `agent_id`/`task_id`/`pr_number` через реєстр; «спільні» (кеші) показуються окремим рядком і не приписуються агенту.

## 8. Запобіжники проти руйнівних команд

8.1. Заборонено: `docker system prune -a`, `docker system prune --volumes`, `docker volume prune`, `Remove-Item -Recurse -Force` на коренях, `rm -rf`, `git clean -xfd` поза предикатом. Дозволено для Docker лише `docker image prune` (dangling) — і лише якщо Docker узагалі з'явиться (аудит 2026-12-08: `docker` на машині відсутній, `robocopy` присутній).
8.2. Будь-яке видалення — через API сервісу; агент не має права видаляти нічого поза власним worktree (AGENTS.md §2.10).
8.3. Валідація шляху перед видаленням: абсолютний шлях, `realpath` не є reparse point, префікс ∈ {`worktrees\`, `infra\state\logs\`, `infra\tmp\`, `infra\state\archive\`}, відсутність `..`, довжина в межах бюджету WT §3.4. Інакше `PATH_REJECTED`.
8.4. Кожне видалення логується: `disk_cleanup_audit(id, at, path, kind, bytes_freed, dry_run, reason, job_id)`; без рядка аудиту видалення не відбувається.
8.5. **Dry-run обов'язковий перші 2 тижні**: `disk_cleanup_dry_run = true` до 2026-12-22; у цьому режимі сервіс лише формує план (`prd disk-cleanup --dry-run`) і пише `bytes_freed` як прогноз. Вимкнення — явне рішення власника з записом в аудиті.
8.6. Резерв під сборку: job не стартує, якщо `free − expected_output < disk_min_free_during_build_gb` (`INSUFFICIENT_DISK`) — інакше build падає посеред prerender і лишає сміття.

## 9. Метрики й звітність (§54)

9.1. `bytes_freed_per_day` (за kind і сумарно), `cleanups_total`, `cleanups_blocked` з розподілом за reason code, `free_space_gb` (min/avg за день), `top_consumers` (10), `dry_run_plan_bytes`.
9.2. Щоденний звіт у `infra/state/reports/disk-YYYYMMDD.json`; тижневий — власнику, якщо `cleanups_blocked > 0` або тренд вільного місця від'ємний другий тиждень поспіль.
9.3. Метрики будуються лише з фактичних подій `disk_cleanup_audit`/`disk_samples` (§54: «лише фактично зареєстровані події»), без оцінок «на око».

## 10. Приймання (§41, §62.18)

| # | Сценарій | Тест | Перевірка |
|---|---|---|---|
| 1 | Читання вільного місця | `DSK-01` | `statfs` = `Get-PSDrive` ±2% |
| 2 | Пороги й адаптація | `DSK-02` | 29.9 GB ⇒ WARNING; 14.9 GB ⇒ CRITICAL; формула §2.1 |
| 3 | Dry-run | `DSK-03` | план без жодного видалення, `bytes_freed` лише прогноз |
| 4 | Allowlist-видалення | `DSK-04` | видалено рівно `dist/`, решта файлів ціла, аудит заповнений |
| 5 | Denylist | `DSK-05` | `.env.local` і `user-data/` не видалені ⇒ `CLEANUP_BLOCKED` |
| 6 | Retention логів | `DSK-06` | 15-денний лог видалено, 13-денний збережено |
| 7 | WARNING-sweep | `DSK-07` | порядок 5A дотримано, `bytes_freed_total` > 0, місце зросло |
| 8 | CRITICAL-recovery | `DSK-08` | пауза job → sweep → recheck → повідомлення, якщо < 15 GB |
| 9 | Заборона Docker prune | `DSK-09` | команда відхилена allowlist-ом, інцидент записано |
| 10 | Замір розміру | `DSK-10` | robocopy = walker ±1%, довгий шлях 300+ символів оброблено |
| 11 | Top-10 і атрибуція | `DSK-11` | 10 рядків, агенти/PR коректні, кеші окремо |
| 12 | Метрики | `DSK-12` | `bytes_freed_per_day`, `cleanups_blocked` за reasons |
| 18 | Нестача диска end-to-end (§62.18) | `DSK-18` / `A62-18` | fake free 12 GB ⇒ CRITICAL-шлях, worktree видаляється лише за WT §7 |

10.1. **Симуляція низького диска без ризику**: інтерфейс `FreeSpaceProvider` із двома реалізаціями — `SystemFreeSpaceProvider` (`statfs`) і `FakeFreeSpaceProvider` (конфіг `PRD_FAKE_FREE_GB=12`, сценарій `PRD_FAKE_FREE_SEQUENCE="40,29,12,55"` для перевірки переходів). Тести ніколи не заповнюють реальний диск; `DSK-18` виконується лише з fake-провайдером і реальним (малим) тестовим worktree.
10.2. Керований час для retention: `Clock`-інтерфейс (WT §12.1) + `--now`; 30-денні артефакти перевіряються зсувом mtime у фікстурі, а не очікуванням.
10.3. Кожен тест ПОВИНЕН перевіряти три речі: план/аудит, фактичний диск, збереження даних користувача (§74: не відзначати неперевірене завершеним).
