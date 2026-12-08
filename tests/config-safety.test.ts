import { describe, it, expect } from 'vitest';
import { readFileSync, existsSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';

const ROOT = process.cwd();
const read = (rel: string) => readFileSync(resolve(ROOT, rel), 'utf8');

/**
 * Ці тести захищають інваріанти, які MASTER-PLAN забороняє послаблювати
 * конфігурацією (§6, §13, §47, §58) і гігієну секретів (SEC-S1, W0-01).
 * Вони мають падати ДО того, як зміна потрапить у main.
 */
describe('pr-dispatcher.toml: жорсткі інваріанти', () => {
  // Прибираємо коментарі, щоб `key = 4   # пояснення` читалося як значення 4.
  const toml = read('pr-dispatcher.toml')
    .split('\n')
    .map((line) => line.replace(/\s+#.*$/, ''))
    .join('\n');
  const num = (key: string) => {
    const m = toml.match(new RegExp(`^[ \\t]*${key}[ \\t]*=[ \\t]*(\\d+)[ \\t]*$`, 'm'));
    return m ? Number(m[1]) : NaN;
  };
  const bool = (key: string) => {
    const m = toml.match(new RegExp(`^[ \\t]*${key}[ \\t]*=[ \\t]*(true|false)[ \\t]*$`, 'm'));
    return m ? m[1] === 'true' : undefined;
  };

  it('глобальний ліміт тестових воркерів дорівнює 4 і не може бути більшим', () => {
    const workers = num('max_concurrent_test_workers');
    expect(workers).toBe(4);
    expect(workers).toBeLessThanOrEqual(4);
  });

  it('диспетчер не дозволяє віддалені, прод-тести чи прод-збірки', () => {
    expect(bool('allow_remote_tests')).toBe(false);
    expect(bool('allow_production_tests')).toBe(false);
    expect(bool('allow_production_builds')).toBe(false);
  });

  it('одночасно виконується не більше одного merge і одного deployment', () => {
    expect(num('max_concurrent_merges_per_branch')).toBe(1);
    expect(num('max_concurrent_deployments_per_environment')).toBe(1);
  });

  it('агентам заборонено пушити в main і деплоїти', () => {
    expect(bool('allow_direct_main_push_by_agents')).toBe(false);
    expect(bool('allow_agent_production_deployment')).toBe(false);
  });

  it('shadow-режим не може мати auto_merge = true (ADR-009)', () => {
    const shadow = bool('shadow_mode');
    const autoMerge = bool('auto_merge');
    expect(shadow).toBe(true);
    expect(autoMerge).toBe(false);
  });

  it('ліміт батчу не перевищує 10 PR, вікно — у межах 60–300 с', () => {
    expect(num('maximum_batch_size')).toBeLessThanOrEqual(10);
    expect(num('minimum_batch_window_seconds')).toBeGreaterThanOrEqual(60);
    expect(num('maximum_batch_window_seconds')).toBeLessThanOrEqual(300);
    expect(num('minimum_batch_window_seconds')).toBeLessThanOrEqual(
      num('maximum_batch_window_seconds'),
    );
  });

  it('видалення worktree не форсоване за замовчуванням', () => {
    expect(bool('worktree_force_delete')).toBe(false);
  });

  it('містить усі ключі зі специфікації §58 з очікуваними значеннями', () => {
    // Значення = MASTER-PLAN §58, крім чотирьох свідомих відхилень (ADRx).
    const expected: Record<string, number | boolean | string> = {
      target_branch: 'main',
      test_execution_location: 'local',
      allow_remote_tests: false,
      allow_production_tests: false,
      allow_production_builds: false,
      max_concurrent_test_workers: 4,
      default_test_workers_per_job: 1,
      minimum_batch_window_seconds: 60,
      maximum_batch_window_seconds: 300,
      maximum_batch_size: 10,
      minimum_batch_size: 1,
      polling_interval_seconds: 60,
      max_concurrent_merges_per_branch: 1,
      max_concurrent_deployments_per_environment: 1,
      infrastructure_retry_limit: 2,
      agent_fix_attempt_limit: 3,
      worktree_idle_ttl_hours: 24,
      worktree_cleanup_interval_minutes: 15,
      dirty_worktree_warning_hours: 72,
      worktree_cleanup_on_startup: true,
      worktree_force_delete: false,
      disk_warning_free_gb: 30,
      disk_critical_free_gb: 15,
      auto_rollback: true,
      require_current_ci: true,
      require_integration_ci: true,
      allow_direct_main_push_by_agents: false,
      allow_agent_production_deployment: false,
    };

    for (const [key, want] of Object.entries(expected)) {
      const got = typeof want === 'number' ? num(key) : typeof want === 'boolean' ? bool(key) : null;
      if (typeof want === 'string') {
        const m = toml.match(new RegExp(`^[ \\t]*${key}[ \\t]*=[ \\t]*"([^"]*)"`, 'm'));
        expect(m?.[1], `ключ ${key} відсутній або не рядок`).toBe(want);
      } else {
        expect(got, `ключ ${key} відсутній або має інше значення`).toBe(want);
      }
    }
  });

  it('свідомі відхилення від §58 зафіксовані й мають дозволені значення', () => {
    // ADR-001: власна черга замість native merge queue.
    expect(toml).toMatch(/^[ \t]*integration_mode[ \t]*=[ \t]*"custom_queue"/m);
    // ADR-002: локальний runner, бо CI у проєкті немає.
    expect(toml).toMatch(/^[ \t]*ci_provider[ \t]*=[ \t]*"local_runner"/m);
    // ADR-009: запис у main і deploy вимкнені до виконання умов активації.
    expect(bool('auto_merge')).toBe(false);
    expect(bool('auto_deploy')).toBe(false);
  });
});

describe('гігієна секретів', () => {
  it('.env не відслідковується git', () => {
    let tracked: string[] = [];
    try {
      tracked = execFileSync('git', ['ls-files'], { cwd: ROOT, encoding: 'utf8' })
        .split('\n')
        .map((s) => s.trim())
        .filter(Boolean);
    } catch {
      // git недоступний — тест не може перевірити, але не має падати хибно
      return;
    }
    expect(tracked).not.toContain('.env');
    expect(tracked).not.toContain('.env.local');
    expect(tracked).toContain('.env.example');
  });

  it('.gitignore закриває .env і залишає .env.example', () => {
    const ignore = read('.gitignore');
    expect(ignore).toMatch(/^\.env$/m);
    expect(ignore).not.toMatch(/^\.env\.example$/m);
  });

  it('.env.example містить лише плейсхолдери', () => {
    expect(existsSync(resolve(ROOT, '.env.example'))).toBe(true);
    const lines = read('.env.example')
      .split('\n')
      .map((l) => l.trim())
      .filter((l) => l && !l.startsWith('#') && l.includes('='));

    expect(lines.length).toBeGreaterThan(0);
    for (const line of lines) {
      const value = line.slice(line.indexOf('=') + 1).trim();
      // Значення або порожнє, або містить явний плейсхолдер <...> / ${...}.
      // Реальний ключ (UUID, JWT, G-XXXXXXXXXX, 32+ символів) сюди не пройде.
      const isPlaceholder = value === '' || /<[^>]+>/.test(value) || /\$\{[^}]+\}/.test(value);
      expect(
        isPlaceholder,
        `${line.slice(0, line.indexOf('='))} має містити плейсхолдер, а не реальне значення`,
      ).toBe(true);
    }
  });
});

describe('обовʼязкові npm-скрипти (ADR-013)', () => {
  it('містить typecheck, lint, check:secrets, test, verify', () => {
    const pkg = JSON.parse(read('package.json')) as { scripts: Record<string, string> };
    for (const name of ['typecheck', 'lint', 'check:secrets', 'test', 'verify']) {
      expect(pkg.scripts[name], `немає скрипта ${name}`).toBeTruthy();
    }
  });

  it('lint виконується без попереджень (--max-warnings=0)', () => {
    const pkg = JSON.parse(read('package.json')) as { scripts: Record<string, string> };
    expect(pkg.scripts.lint).toContain('--max-warnings=0');
  });

  it('лишився рівно один lock-файл', () => {
    expect(existsSync(resolve(ROOT, 'package-lock.json'))).toBe(true);
    expect(existsSync(resolve(ROOT, 'bun.lockb'))).toBe(false);
    expect(existsSync(resolve(ROOT, 'yarn.lock'))).toBe(false);
    expect(existsSync(resolve(ROOT, 'pnpm-lock.yaml'))).toBe(false);
  });
});
