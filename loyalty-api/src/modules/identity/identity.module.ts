import { Module, OnApplicationShutdown, Provider } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Redis } from 'ioredis';
import { APP_DB, CommonModule, PLATFORM_DB } from '../../common/common.module';
import { KyselyDatabase } from '../../common/tenancy/tenant-context';
import { OtpRateLimiter } from '../../common/auth/otp';
import { AuditModule } from '../audit/audit.module';
import { TenancyModule } from '../tenancy/tenancy.module';
import { CampaignsModule } from '../campaigns/campaigns.module';
import { AuthController } from './auth.controller';
import { StaffController } from './staff.controller';
import { SHOP_IDENTITY_DEPS, ShopIdentityService, ShopIdentityServiceDependencies, KyselyMembershipDirectory, KyselyRefreshTokenStore, RedisConfigError, RedisOtpRateStore } from './shop-identity.service';
import { LinkingService } from './linking.service';
import { RedisMfaSessionStore, RedisStaffLockoutStore, STAFF_LOGIN_DEPS, StaffLoginDependencies, StaffService } from './staff.service';

/**
 * Identity (spec src/modules/identity): shop identities and sessions, the
 * linking routes, staff users with per-tenant roles and the maker-checker
 * approval lifecycle. Depends on the tenancy module only for applying an
 * approved settings change; Redis backs the OTP rate limiter, the staff
 * lockout and the mfa step.
 */

const REDIS = 'IDENTITY_REDIS_CLIENT';

class ManagedRedisClient implements OnApplicationShutdown {
  readonly client: Redis;

  constructor(config: ConfigService) {
    const url = config.get<string>('REDIS_URL');
    if (!url) {
      throw new RedisConfigError();
    }
    this.client = new Redis(url, { lazyConnect: false, maxRetriesPerRequest: 2 });
  }

  async onApplicationShutdown(): Promise<void> {
    await this.client.quit();
  }
}

const redisProvider: Provider = {
  provide: REDIS,
  inject: [ConfigService],
  useFactory: (config: ConfigService): ManagedRedisClient => new ManagedRedisClient(config),
};

const shopIdentityDepsProvider: Provider = {
  provide: SHOP_IDENTITY_DEPS,
  inject: [REDIS, APP_DB, PLATFORM_DB],
  useFactory: (
    redis: ManagedRedisClient,
    db: KyselyDatabase,
    platformDb: KyselyDatabase,
  ): ShopIdentityServiceDependencies => ({
    limiter: new OtpRateLimiter(new RedisOtpRateStore(redis.client)),
    refreshStore: new KyselyRefreshTokenStore(db),
    directory: new KyselyMembershipDirectory(db, platformDb),
  }),
};

const staffLoginDepsProvider: Provider = {
  provide: STAFF_LOGIN_DEPS,
  inject: [REDIS],
  useFactory: (redis: ManagedRedisClient): StaffLoginDependencies => ({
    lockout: new RedisStaffLockoutStore(redis.client),
    mfa: new RedisMfaSessionStore(redis.client),
  }),
};

@Module({
  imports: [CommonModule, AuditModule, TenancyModule, CampaignsModule],
  controllers: [AuthController, StaffController],
  providers: [
    redisProvider,
    shopIdentityDepsProvider,
    staffLoginDepsProvider,
    ShopIdentityService,
    LinkingService,
    StaffService,
  ],
  exports: [ShopIdentityService, LinkingService, StaffService],
})
export class IdentityModule {}
