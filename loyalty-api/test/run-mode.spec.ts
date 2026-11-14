import { describe, expect, it } from 'vitest';
import { AppModule } from '../src/app.module';
import { CommonModule } from '../src/common/common.module';
import { HealthModule } from '../src/modules/health/health.module';
import { IdentityModule } from '../src/modules/identity/identity.module';
import { LedgerModule } from '../src/modules/ledger/ledger.module';
import { TenancyModule } from '../src/modules/tenancy/tenancy.module';
import { UnknownRunModeError, modulesForRunMode } from '../src/run-modes';

describe('modulesForRunMode', () => {
  it('composes the api feature set with the shared common module', () => {
    const composed = modulesForRunMode('api');
    expect(composed.module).toBe(AppModule);
    expect(composed.imports).toContain(CommonModule);
    expect(composed.imports).toContain(HealthModule);
    expect(composed.imports).toContain(TenancyModule);
    expect(composed.imports).toContain(IdentityModule);
  });

  it('composes worker and scheduler with the common module and the ledger (postings run on the worker, the expire cron on the scheduler)', () => {
    expect(modulesForRunMode('worker').imports).toEqual([CommonModule, LedgerModule]);
    expect(modulesForRunMode('scheduler').imports).toEqual([CommonModule, LedgerModule]);
  });

  it('refuses an unknown run mode with UnknownRunModeError', () => {
    expect(() => modulesForRunMode('bogus')).toThrow(UnknownRunModeError);
  });
});
