import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['test/**/*.spec.ts', 'test/**/*.e2e-spec.ts'],
    environment: 'node',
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
