import { BadRequestException, Body, Controller, Get, Param, Patch, Post, Put, Query, UseFilters, UseGuards, UseInterceptors } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { uuidv7 } from '../../common/tenancy/tenant-context';
import { AccessTokenGuard, ApiErrorFilter, CurrentClaims, PlatformOperatorGuard, RolesGuard } from '../shared/api-boundary';
import { AuditInterceptor } from '../audit/audit.interceptor';
import { SettingsPatch, TenantSettingsService } from './tenant-settings.service';
import { CreateTenantCommand, TenancyService } from './tenancy.service';

/**
 * The tenant settings and platform console surface (api.md sections 13
 * and 15). Settings reads are staff routes; PUT /v1/settings and the
 * branding check are Super Admin (maker) routes; the /v1/platform/*
 * routes run without a tenant and are refused for any other caller.
 * Every tenant-scoped mutation and export lands an audit_record row
 * through the audit interceptor; the platform routes audit through
 * platformOps. Errors reach the client as the api.md envelope through
 * the shared filter.
 */
@ApiTags('tenancy')
@Controller()
@UseFilters(new ApiErrorFilter())
@UseGuards(AccessTokenGuard)
@UseInterceptors(AuditInterceptor)
export class TenantSettingsController {
  constructor(
    private readonly settings: TenantSettingsService,
    private readonly tenancy: TenancyService,
  ) {}

  /* ----------------------- section 13 ----------------------- */

  @Get('settings')
  @UseGuards(new RolesGuard(['SUPER_ADMIN', 'TM_MAKER', 'TM_CHECKER', 'FINANCE', 'SUPPORT', 'AUDITOR']))
  getSettings(@CurrentClaims() claims: { kind: string; tenantId: string }) {
    return this.settings.getSettings(this.requireTenant(claims));
  }

  @Put('settings')
  @UseGuards(new RolesGuard(['SUPER_ADMIN']))
  async putSettings(@CurrentClaims() claims: { kind: string; tenantId: string; staffUserId: string }, @Body() body: SettingsPatch) {
    if (typeof body !== 'object' || body === null || Object.keys(body).length === 0) {
      throw new BadRequestException('a partial settings body is required');
    }
    return this.settings.submitSettingsChange(this.requireTenant(claims), claims.staffUserId, body, uuidv7());
  }

  @Post('settings/branding/check')
  @UseGuards(new RolesGuard(['SUPER_ADMIN']))
  checkBranding(@Body() body: { accent?: string }) {
    if (typeof body.accent !== 'string') {
      throw new BadRequestException('accent is required');
    }
    return this.settings.checkBranding(body.accent);
  }

  /* ----------------------- section 15 ----------------------- */

  @Get('platform/tenants')
  @UseGuards(PlatformOperatorGuard)
  listTenants() {
    return this.tenancy.listTenants();
  }

  @Post('platform/tenants')
  @UseGuards(PlatformOperatorGuard)
  async createTenant(@CurrentClaims() claims: { kind: string; staffUserId: string }, @Body() body: { name?: string; code?: string; accent?: string; admin_email?: string }) {
    if (typeof body.name !== 'string' || typeof body.code !== 'string' || typeof body.accent !== 'string' || typeof body.admin_email !== 'string') {
      throw new BadRequestException('name, code, accent and admin_email are required');
    }
    const command: CreateTenantCommand = { name: body.name, code: body.code, accent: body.accent, admin_email: body.admin_email };
    return this.tenancy.createTenant(claims.staffUserId, command);
  }

  @Patch('platform/tenants/:tenantId')
  @UseGuards(PlatformOperatorGuard)
  async updateTenant(@CurrentClaims() claims: { kind: string; staffUserId: string }, @Param('tenantId') tenantId: string, @Body() body: { status?: string; features?: Record<string, boolean> }) {
    if (body.status === undefined && body.features === undefined) {
      throw new BadRequestException('status or features are required');
    }
    return this.tenancy.updateTenant(claims.staffUserId, tenantId, body);
  }

  @Get('platform/distributor-accounts')
  @UseGuards(PlatformOperatorGuard)
  listDistributorAccounts() {
    return this.tenancy.listDistributorAccounts();
  }

  @Post('platform/distributor-accounts')
  @UseGuards(PlatformOperatorGuard)
  async createDistributorAccount(@CurrentClaims() claims: { kind: string; staffUserId: string }, @Body() body: { name?: string; tax_code?: string; sftp?: boolean; api?: boolean }) {
    if (typeof body.name !== 'string' || body.name.trim() === '') {
      throw new BadRequestException('name is required');
    }
    return this.tenancy.createDistributorAccount(claims.staffUserId, {
      name: body.name,
      tax_code: body.tax_code,
      sftp: body.sftp === true,
      api: body.api === true,
    });
  }

  @Post('platform/distributor-accounts/:accountId/link')
  @UseGuards(PlatformOperatorGuard)
  async linkDistributor(@CurrentClaims() claims: { kind: string; staffUserId: string }, @Param('accountId') accountId: string, @Body() body: { tenant_id?: string; distributor_code?: string }) {
    if (typeof body.tenant_id !== 'string') {
      throw new BadRequestException('tenant_id is required');
    }
    return this.tenancy.linkDistributor(claims.staffUserId, accountId, { tenant_id: body.tenant_id, distributor_code: body.distributor_code });
  }

  @Get('platform/audit')
  @UseGuards(PlatformOperatorGuard)
  platformAudit(@Query() query: { cursor?: string; limit?: string; tenant_id?: string; actor?: string; from?: string; to?: string }) {
    return this.tenancy.getPlatformAudit('platform.console', {
      cursor: query.cursor,
      limit: query.limit ? Number(query.limit) : undefined,
      tenant_id: query.tenant_id,
      actor: query.actor,
      from: query.from,
      to: query.to,
    });
  }

  private requireTenant(claims: { kind: string; tenantId: string }): string {
    if (claims.kind !== 'staff' || claims.tenantId === '') {
      throw new BadRequestException('a tenant-scoped staff token is required');
    }
    return claims.tenantId;
  }
}
