#!/usr/bin/env node
/**
 * prd/secrets — обов'язкова перевірка (ADR-013).
 *
 * Гарантує, що в репозиторії немає відслідкованих файлів конфігурації
 * з реальними значеннями і що в тексті немає типових секретних шаблонів.
 *
 * Виходи: 0 — чисто, 1 — знайдено порушення (деталі у stderr).
 * Залежностей немає: лише node:child_process, node:fs, node:path.
 */
import { execFileSync } from 'node:child_process';
import { readFileSync, statSync } from 'node:fs';
import { extname, join } from 'node:path';

const REPO_ROOT = process.cwd();
const MAX_FILE_BYTES = 512 * 1024;

/** Файли, які не можна відслідковувати git-ом взагалі. */
const FORBIDDEN_TRACKED = [
  /(^|\/)\.env$/,
  /(^|\/)\.env\.local$/,
  /(^|\/)\.env\.[a-z]+\.local$/,
  /(^|\/)id_rsa$/,
  /(^|\/)\.npmrc$/,
  /(^|\/)github-app.*\.pem$/,
];

/** Бінарні/генеровані розширення, які не скануємо на текст. */
const SKIP_EXT = new Set([
  '.png', '.jpg', '.jpeg', '.webp', '.gif', '.ico', '.svg', '.pdf',
  '.zip', '.gz', '.tar', '.woff', '.woff2', '.ttf', '.eot', '.mp4', '.mov',
  '.lockb', '.tsbuildinfo',
]);

/** Типові шаблони секретів. Кожен смислений лише поза .env.example. */
const SECRET_PATTERNS = [
  { name: 'GitHub token (gho_)', re: /\bgho_[A-Za-z0-9]{20,}/g },
  { name: 'GitHub token (ghp_)', re: /\bghp_[A-Za-z0-9]{20,}/g },
  { name: 'GitHub App token (ghs_)', re: /\bghs_[A-Za-z0-9]{20,}/g },
  { name: 'GitHub fine-grained (github_pat_)', re: /\bgithub_pat_[A-Za-z0-9_]{20,}/g },
  { name: 'OpenAI/DeepSeek key (sk-)', re: /\bsk-[A-Za-z0-9]{16,}/g },
  { name: 'AWS access key', re: /\bAKIA[0-9A-Z]{16}\b/g },
  { name: 'Private key block', re: /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/g },
];

/**
 * JWT перевіряються окремо: публічний anon-ключ Supabase — це теж JWT,
 * і він за задумом потрапляє у клієнтський бандл. Небезпечний лише
 * service_role (повний доступ в обхід RLS).
 */
const JWT_RE = /\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b/g;
const DANGEROUS_JWT_ROLES = new Set(['service_role', 'supabase_admin']);

function jwtRole(token) {
  try {
    const payload = token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
    const json = JSON.parse(Buffer.from(payload, 'base64').toString('utf8'));
    return typeof json.role === 'string' ? json.role : null;
  } catch {
    return null;
  }
}

/** Значення-плейсхолдери, які не є секретами. */
const PLACEHOLDER = /^(<[^>]+>|\$\{[^}]+\}|changeme|example|your[-_]?key|test|dummy|xxx+|placeholder)$/i;

function fail(lines) {
  for (const l of lines) console.error(l);
  console.error(`\nprd/secrets: ${lines.length} problem(s) found.`);
  process.exit(1);
}

function trackedFiles() {
  const out = execFileSync('git', ['ls-files', '-z'], {
    cwd: REPO_ROOT,
    encoding: 'utf8',
    maxBuffer: 32 * 1024 * 1024,
  });
  return out.split('\0').filter(Boolean);
}

const problems = [];
const files = trackedFiles();

// 1. Заборонені відслідковані файли.
for (const f of files) {
  if (FORBIDDEN_TRACKED.some((re) => re.test(f))) {
    problems.push(`TRACKED_SECRET_FILE  ${f}  — файл із локальними значеннями не має бути в git (git rm --cached ${f})`);
  }
}

// 2. Сканування вмісту.
for (const f of files) {
  if (SKIP_EXT.has(extname(f).toLowerCase())) continue;
  if (f === '.env.example') continue; // тут навмисно плейсхолдери
  let stat;
  try {
    stat = statSync(join(REPO_ROOT, f));
  } catch {
    continue; // видалений, але ще в індексі
  }
  if (!stat.isFile() || stat.size > MAX_FILE_BYTES) continue;

  let text;
  try {
    text = readFileSync(join(REPO_ROOT, f), 'utf8');
  } catch {
    continue;
  }
  if (text.includes('\u0000')) continue; // бінарний

  for (const { name, re } of SECRET_PATTERNS) {
    re.lastIndex = 0;
    const match = re.exec(text);
    if (match) {
      const line = text.slice(0, match.index).split('\n').length;
      // Маскуємо: показуємо лише префікс, щоб не роздрукувати секрет у лог.
      const preview = match[0].slice(0, 8) + '…';
      problems.push(`SECRET_PATTERN  ${f}:${line}  ${name}  (${preview})`);
    }
  }

  // JWT: блокуємо лише привілейовані ролі, публічні anon-ключі дозволені.
  JWT_RE.lastIndex = 0;
  let jwt;
  while ((jwt = JWT_RE.exec(text)) !== null) {
    const role = jwtRole(jwt[0]);
    if (role && DANGEROUS_JWT_ROLES.has(role)) {
      const line = text.slice(0, jwt.index).split('\n').length;
      problems.push(`PRIVILEGED_JWT  ${f}:${line}  role=${role} — такий ключ не може бути ні в коді, ні в бандлі`);
    }
  }

  // 3. Непорожні значення у файлах, що виглядають як .env-копії.
  if (/\.env(\.example)?$/.test(f) && f !== '.env.example') {
    for (const [i, raw] of text.split('\n').entries()) {
      const line = raw.trim();
      if (!line || line.startsWith('#')) continue;
      const eq = line.indexOf('=');
      if (eq < 0) continue;
      const value = line.slice(eq + 1).trim().replace(/^["']|["']$/g, '');
      if (value && !PLACEHOLDER.test(value) && value.length > 12) {
        problems.push(`ENV_REAL_VALUE  ${f}:${i + 1}  ${line.slice(0, eq)} має непорожнє значення`);
      }
    }
  }
}

if (problems.length > 0) fail(problems);

console.log(`prd/secrets: OK — ${files.length} відслідкованих файлів перевірено, секретів не знайдено.`);
