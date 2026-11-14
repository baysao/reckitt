import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { ColumnCryptoKeys, loadColumnCryptoKeys } from './crypto/column-crypto';
import { createPlatformPool, KyselyDatabase } from './tenancy/tenant-context';

/** Injection token for the platform_ops pool built from PLATFORM_DATABASE_URL. */
export const PLATFORM_DB = 'LOYALTY_PLATFORM_DB';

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

@Module({
  imports: [ConfigModule.forRoot({ isGlobal: true })],
  providers: [platformPoolProvider, columnCryptoKeysProvider],
  exports: [platformPoolProvider, columnCryptoKeysProvider],
})
export class CommonModule {}
