import { Module } from '@nestjs/common';
import { CommonModule } from '../../common/common.module';
import { AuditModule } from '../audit/audit.module';
import { TenantSettingsController } from './tenant-settings.controller';
import { TenantSettingsService } from './tenant-settings.service';
import { TenancyService } from './tenancy.service';

/**
 * Tenancy (spec src/modules/tenancy): tenants and their settings, the
 * branding contrast gate, the platform console and its audit trail. The
 * audit interceptor rides the tenant-scoped controller routes (see the
 * controller's UseInterceptors); platform routes audit through
 * platformOps instead.
 */
@Module({
  imports: [CommonModule, AuditModule],
  controllers: [TenantSettingsController],
  providers: [TenantSettingsService, TenancyService],
  exports: [TenantSettingsService, TenancyService],
})
export class TenancyModule {}
