import { DynamicModule, Type } from '@nestjs/common';
import { AppModule } from './app.module';
import { CommonModule } from './common/common.module';
import { HealthModule } from './modules/health/health.module';
import { TenancyModule } from './modules/tenancy/tenancy.module';
import { IdentityModule } from './modules/identity/identity.module';
import { MasterDataModule } from './modules/master-data/master-data.module';
import { AuditModule } from './modules/audit/audit.module';
import { CampaignsModule } from './modules/campaigns/campaigns.module';
import { LedgerModule } from './modules/ledger/ledger.module';

export type RunMode = 'api' | 'worker' | 'scheduler';

export class UnknownRunModeError extends Error {
  constructor(mode: string) {
    super(`Unknown RUN_MODE "${mode}". Expected api, worker, or scheduler.`);
    this.name = 'UnknownRunModeError';
  }
}

export interface RunModeDefinition {
  readonly featureModules: Type[];
}

export const RUN_MODE_REGISTRY: Record<RunMode, RunModeDefinition> = {
  api: { featureModules: [HealthModule, TenancyModule, IdentityModule, MasterDataModule, AuditModule, CampaignsModule, LedgerModule] },
  worker: { featureModules: [LedgerModule] },
  scheduler: { featureModules: [LedgerModule] },
};

export function isRunMode(value: string): value is RunMode {
  return Object.prototype.hasOwnProperty.call(RUN_MODE_REGISTRY, value);
}

export function parseRunMode(value: string): RunMode {
  if (isRunMode(value)) {
    return value;
  }
  throw new UnknownRunModeError(value);
}

export function modulesForRunMode(mode: string): DynamicModule {
  const runMode = parseRunMode(mode);
  const { featureModules } = RUN_MODE_REGISTRY[runMode];
  return {
    module: AppModule,
    imports: [CommonModule, ...featureModules],
  };
}
