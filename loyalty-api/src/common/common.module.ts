import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { Kysely, PostgresDialect } from 'kysely';
// @ts-expect-error pg ships no type declarations and @types/pg is not a dependency of this repo; only a Pool is constructed here
import { Pool } from 'pg';
import { ColumnCryptoKeys, loadColumnCryptoKeys } from './crypto/column-crypto';
import { createPlatformPool, KyselyDatabase } from './tenancy/tenant-context';

/** Injection token for the platform_ops pool built from PLATFORM_DATABASE_URL. */
export const PLATFORM_DB = 'LOYALTY_PLATFORM_DB';

/** Injection token for the application pool built from DATABASE_URL (no BYPASSRLS). */
export const APP_DB = 'LOYALTY_APP_DB';

/** Injection token for the column crypto keys read from the environment. */
export const COLUMN_CRYPTO_KEYS = 'LOYALTY_COLUMN_CRYPTO_KEYS';

const envFromConfig = (config: ConfigService): Record<string, string | undefined> => ({
  PLATFORM_DATABASE_URL: config.get<string | undefined>('PLATFORM_DATABASE_URL'),
  MASTER_KEY: config.get<string | undefined>('MASTER_KEY'),
  BLIND_INDEX_KEY: config.get<string | undefined>('BLIND_INDEX_KEY'),
  MASTER_KEY_VERSION: config.get<string | undefined>('MASTER_KEY_VERSION'),
});

const platformPoolProvider = {
  provide: PLATFORM_DB,
  inject: [ConfigService],
  useFactory: (config: ConfigService): KyselyDatabase => createPlatformPool(envFromConfig(config)),
};

const columnCryptoKeysProvider = {
  provide: COLUMN_CRYPTO_KEYS,
  inject: [ConfigService],
  useFactory: (config: ConfigService): ColumnCryptoKeys => loadColumnCryptoKeys(envFromConfig(config)),
};

/**
 * The application pool over DATABASE_URL. Added in 01-03: the tenancy and
 * identity modules are the first tenants of it; until then the kernel only
 * shipped the platform_ops pool.
 */
const appPoolProvider = {
  provide: APP_DB,
  inject: [ConfigService],
  useFactory: (config: ConfigService): KyselyDatabase => {
    const url = config.get<string | undefined>('DATABASE_URL');
    if (!url) {
      throw new Error('DATABASE_URL is missing: the application pool cannot be built without it');
    }
    return new Kysely<Record<string, never>>({
      dialect: new PostgresDialect({ pool: new Pool({ connectionString: url }) }),
    });
  },
};

@Module({
  imports: [ConfigModule.forRoot({ isGlobal: true })],
  providers: [appPoolProvider, platformPoolProvider, columnCryptoKeysProvider],
  exports: [appPoolProvider, platformPoolProvider, columnCryptoKeysProvider],
})
export class CommonModule {}
