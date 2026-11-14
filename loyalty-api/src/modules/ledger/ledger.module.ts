import { Module } from '@nestjs/common';
import PgBoss from 'pg-boss';
import { ConfigService } from '@nestjs/config';
import { CommonModule } from '../../common/common.module';
import { createEventPublisher, EventPublisher } from '../../common/events/publish';
import { LedgerService } from './ledger.service';

/** Injection token for the event publisher every posting goes out through. */
export const EVENT_PUBLISHER = 'LOYALTY_EVENT_PUBLISHER';

/**
 * The pg-boss instance is constructed lazily here - v10 performs no I/O
 * until start(), which the worker run mode calls (phase 5 wires the
 * worker start and createQueuesAtStartup). The api and scheduler modes
 * carry the provider so the DI graph is complete everywhere, and the
 * publisher only ever issues sends bound to an open transaction.
 */
/**
 * The api mode posts LedgerPosted (D4: events are jobs in the same
 * transaction), but pg-boss's schema exists only after a start() - the
 * worker's start is NOT a precondition for the api's writes. The
 * publisher therefore starts the boss lazily on the first send
 * (idempotent in pg-boss v10); later sends reuse it.
 */
function createLazyStartedPublisher(url: string): EventPublisher {
  const boss = new PgBoss({ connectionString: url });
  let started: Promise<PgBoss> | null = null;
  const ensureStarted = (): Promise<PgBoss> => {
    started ??= boss.start().then(() => boss);
    return started;
  };
  const delegate = createEventPublisher(boss);
  return {
    async publish(trx, name, payload) {
      await ensureStarted();
      return delegate.publish(trx, name, payload);
    },
  };
}

const eventPublisherProvider = {
  provide: EVENT_PUBLISHER,
  inject: [ConfigService],
  useFactory: (config: ConfigService): EventPublisher => {
    const url = config.get<string | undefined>('DATABASE_URL');
    if (!url) {
      throw new Error('DATABASE_URL is missing: the ledger event publisher cannot be built without it');
    }
    return createLazyStartedPublisher(url);
  },
};

/**
 * The ledger module (spec src/modules/ledger): the only writer of the
 * ledger tables. Plan 02-01 landed the provisioning helpers (accounts.ts)
 * and this module home; plan 02-02 adds LedgerService and the event
 * publisher provider, and registers the module in run-modes.ts.
 */
@Module({
  imports: [CommonModule],
  providers: [eventPublisherProvider, LedgerService],
  exports: [LedgerService, EVENT_PUBLISHER],
})
export class LedgerModule {}
