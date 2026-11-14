import { Module } from '@nestjs/common';
import { APP_DB, CommonModule } from '../../common/common.module';
import { EventPublisher } from '../../common/events/publish';
import { KyselyDatabase } from '../../common/tenancy/tenant-context';
import { AuditModule } from '../audit/audit.module';
import { EVENT_PUBLISHER, LedgerModule } from '../ledger/ledger.module';
import { LedgerService } from '../ledger/ledger.service';
import { BudgetService } from './budget.service';
import { CampaignsController } from './campaigns.controller';
import { CampaignsService } from './campaigns.service';
import { SimulationService } from './simulation.service';

/**
 * Campaigns (spec src/modules/campaigns): the campaign aggregate, versions,
 * the lifecycle, the maker-checker submission, budget enforcement and the
 * simulation. Identity imports this module for the approval dispatch.
 * BudgetService and CampaignsService co-depend through a setter (the
 * budget applies internal triggers on the campaigns' state table; the
 * campaigns' approval dispatch calls the budget) - the module wires the
 * setter after construction, no forwardRef.
 */
const campaignsProvider = {
  provide: CampaignsService,
  useFactory: (db: KyselyDatabase, ledger: LedgerService, publisher: EventPublisher, budget: BudgetService) => {
    const service = new CampaignsService(db, ledger, publisher);
    service.setBudget(budget);
    return service;
  },
  inject: [APP_DB, LedgerService, EVENT_PUBLISHER, BudgetService],
};

@Module({
  imports: [CommonModule, AuditModule, LedgerModule],
  providers: [campaignsProvider, BudgetService, SimulationService],
  controllers: [CampaignsController],
  exports: [CampaignsService, BudgetService, SimulationService],
})
export class CampaignsModule {}
