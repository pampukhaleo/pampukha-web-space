import { defineConfig } from 'vitest/config';
import { fileURLToPath } from 'node:url';

export default defineConfig({
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  test: {
    environment: 'node',
    include: ['src/**/*.{test,spec}.{ts,tsx}', 'tests/**/*.{test,spec}.{ts,tsx}'],
    // Локальний ліміт воркерів (MASTER-PLAN §6/§7): тести виконуються локально,
    // і один тестовий job не має породжувати більше потоків, ніж йому виділено.
    pool: 'threads',
    poolOptions: {
      threads: { minThreads: 1, maxThreads: 2 },
    },
    reporters: ['default'],
  },
});
