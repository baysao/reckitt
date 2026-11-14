import { describe, expect, it } from 'vitest';
import { AppModule } from '../src/app.module';
import { CommonModule } from '../src/common/common.module';
import { HealthModule } from '../src/modules/health/health.module';
import { IdentityModule } from '../src/modules/identity/identity.module';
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

  it('composes worker and scheduler with the shared common module only', () => {
    expect(modulesForRunMode('worker').imports).toEqual([CommonModule]);
    expect(modulesForRunMode('scheduler').imports).toEqual([CommonModule]);
  });

  it('refuses an unknown run mode with UnknownRunModeError', () => {
    expect(() => modulesForRunMode('bogus')).toThrow(UnknownRunModeError);
  });
});
