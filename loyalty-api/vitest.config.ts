import { defineConfig } from 'vitest/config';
import * as ts from 'typescript';

/**
 * Nest DI reads design:paramtypes metadata for constructor parameters
 * that carry no explicit @Inject token. tsc emits it (emitDecoratorMetadata
 * in tsconfig.json); vitest's default esbuild transform does not, so an
 * in-process boot (Test.createTestingModule over the real module graph)
 * would fail dependency resolution exactly the way the tsx-built seed
 * comments describe. This pre-transform compiles every repo .ts file with
 * tsc's transpileModule (no type checking) and restores the metadata.
 * No new dependency: typescript is already the build's devDependency.
 */
const tsDecoratorMetadata = {
  name: 'ts-decorator-metadata',
  enforce: 'pre' as const,
  transform(code: string, id: string) {
    const file = id.split('?', 2)[0];
    if (!file.endsWith('.ts') || file.endsWith('.d.ts') || file.includes('node_modules')) {
      return null;
    }
    const output = ts.transpileModule(code, {
      compilerOptions: {
        target: ts.ScriptTarget.ES2023,
        module: ts.ModuleKind.ESNext,
        experimentalDecorators: true,
        emitDecoratorMetadata: true,
        useDefineForClassFields: true,
        esModuleInterop: true,
      },
      fileName: file,
    });
    return { code: output.outputText, map: null };
  },
};

export default defineConfig({
  plugins: [tsDecoratorMetadata],
  test: {
    globalSetup: './test/global-setup.ts',
    include: ['test/**/*.spec.ts', 'test/**/*.e2e-spec.ts'],
    environment: 'node',
    pool: 'threads',
    poolOptions: {
      threads: {
        // The suites are pure (in-memory stubs, named errors) and share no
        // mutable state, so per-file isolation buys nothing here.
        isolate: false,
        // One thread: the e2e suites share the compose database and Redis,
        // so a deterministic order beats cross-thread parallelism.
        singleThread: true,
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
