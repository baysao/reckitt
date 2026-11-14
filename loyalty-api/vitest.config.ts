import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['test/**/*.spec.ts', 'test/**/*.e2e-spec.ts'],
    environment: 'node',
    pool: 'threads',
    poolOptions: {
      threads: {
        // The suites are pure (in-memory stubs, named errors) and share no
        // mutable state, so per-file isolation buys nothing here.
        isolate: false,
      },
    },
    coverage: {
      provider: 'v8',
      include: ['src/**/*.ts'],
      exclude: [
        'src/main.ts',
        'src/app.module.ts',
        'src/run-modes.ts',
        'src/common/**',
        'src/modules/health/**',
      ],
      thresholds: {
        branches: 75,
        'src/modules/ledger/**': { branches: 90 },
        'src/modules/rule-engine/**': { branches: 90 },
        'src/modules/redemption/**': { branches: 90 },
        'src/modules/integration-hub/**': { branches: 90 },
        'src/modules/campaigns/**': { branches: 90 },
      },
    },
  },
});
