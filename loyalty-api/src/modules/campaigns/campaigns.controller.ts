import { BadRequestException, Body, Controller, Get, HttpCode, Param, Post, Put, Query, UseFilters, UseGuards, UseInterceptors } from '@nestjs/common';
import { AccessTokenGuard, ApiErrorFilter, CurrentClaims, RolesGuard } from '../shared/api-boundary';
import { AuditInterceptor } from '../audit/audit.interceptor';
import { CampaignDraftBody, CampaignsService } from './campaigns.service';
import { BudgetService } from './budget.service';
import { SimulationService } from './simulation.service';

/**
 * Campaigns routes (api.md section 7). budget-raise, simulate and the
 * over-budget decline are plan 03-03 routes; the nightly earn/return jobs
 * arrive with phase 4.
 */

const STAFF = ['SUPER_ADMIN', 'TM_MAKER', 'TM_CHECKER', 'FINANCE', 'SUPPORT', 'AUDITOR'];
const MAKER = ['SUPER_ADMIN', 'TM_MAKER'];
const CHECKER = ['SUPER_ADMIN', 'TM_CHECKER'];

@Controller()
@UseFilters(new ApiErrorFilter())
@UseGuards(AccessTokenGuard)
@UseInterceptors(AuditInterceptor)
export class CampaignsController {
  constructor(
    private readonly campaigns: CampaignsService,
    private readonly simulation: SimulationService,
    private readonly budget: BudgetService,
  ) {}

  private requireTenant(claims: { kind: string; tenantId?: string }): string {
    if (claims.kind !== 'staff' || !claims.tenantId) {
      throw new BadRequestException('a staff token with a tenant is required');
    }
    return claims.tenantId;
  }

  @Get('campaigns')
  @UseGuards(new RolesGuard(STAFF))
  list(@CurrentClaims() claims: { kind: string; tenantId?: string }, @Query() query: { cursor?: string; limit?: string; status?: string }) {
    return this.campaigns.listCampaigns(this.requireTenant(claims), {
      cursor: query.cursor,
      limit: query.limit ? Number(query.limit) : undefined,
      status: query.status,
    });
  }

  @Post('campaigns')
  @UseGuards(new RolesGuard(MAKER))
  create(@CurrentClaims() claims: { kind: string; tenantId?: string; staffUserId?: string }, @Body() body: CampaignDraftBody) {
    if (typeof body !== 'object' || body === null) {
      throw new BadRequestException('a campaign body is required');
    }
    return this.campaigns.createCampaign(this.requireTenant(claims), claims.staffUserId!, body);
  }

  @Get('campaigns/:id')
  @UseGuards(new RolesGuard(STAFF))
  getOne(@CurrentClaims() claims: { kind: string; tenantId?: string }, @Param('id') id: string) {
    return this.campaigns.getCampaign(this.requireTenant(claims), id);
  }

  @Put('campaigns/:id/draft')
  @UseGuards(new RolesGuard(MAKER))
  draft(@CurrentClaims() claims: { kind: string; tenantId?: string; staffUserId?: string }, @Param('id') id: string, @Body() body: CampaignDraftBody) {
    if (typeof body !== 'object' || body === null) {
      throw new BadRequestException('a campaign body is required');
    }
    return this.campaigns.draftVersion(this.requireTenant(claims), claims.staffUserId!, id, body);
  }

  @Post('campaigns/:id/submit')
  @HttpCode(200)
  @UseGuards(new RolesGuard(MAKER))
  submit(@CurrentClaims() claims: { kind: string; tenantId?: string; staffUserId?: string }, @Param('id') id: string, @Body() body: { version?: number }) {
    return this.campaigns.submitVersion(this.requireTenant(claims), claims.staffUserId!, id, body?.version);
  }

  @Post('campaigns/:id/pause')
  @HttpCode(200)
  @UseGuards(new RolesGuard(CHECKER))
  pause(@CurrentClaims() claims: { kind: string; tenantId?: string; staffUserId?: string }, @Param('id') id: string, @Body() body: { reason?: string }) {
    if (typeof body?.reason !== 'string' || body.reason.trim() === '') {
      throw new BadRequestException('a pause reason is required');
    }
    return this.campaigns.pause(this.requireTenant(claims), claims.staffUserId!, id, body.reason);
  }

  @Post('campaigns/:id/resume')
  @HttpCode(200)
  @UseGuards(new RolesGuard(CHECKER))
  resume(@CurrentClaims() claims: { kind: string; tenantId?: string; staffUserId?: string }, @Param('id') id: string) {
    return this.campaigns.resume(this.requireTenant(claims), claims.staffUserId!, id);
  }

  @Get('campaigns/:id/over-budget')
  @UseGuards(new RolesGuard(STAFF))
  overBudget(@CurrentClaims() claims: { kind: string; tenantId?: string }, @Param('id') id: string, @Query() query: { cursor?: string; limit?: string }) {
    return this.campaigns.getOverBudget(this.requireTenant(claims), id, {
      cursor: query.cursor,
      limit: query.limit ? Number(query.limit) : undefined,
    });
  }

  @Post('campaigns/:id/budget-raise')
  @UseGuards(new RolesGuard(MAKER))
  budgetRaise(@CurrentClaims() claims: { kind: string; tenantId?: string; staffUserId?: string }, @Param('id') id: string, @Body() body: { new_cap?: number; reason?: string }) {
    if (!Number.isInteger(body?.new_cap) || (body.new_cap ?? 0) <= 0) {
      throw new BadRequestException('a positive integer new_cap is required');
    }
    return this.campaigns.submitBudgetRaise(this.requireTenant(claims), claims.staffUserId!, id, body.new_cap!, body.reason ?? '');
  }

  @Post('campaigns/:id/simulate')
  @UseGuards(new RolesGuard([...STAFF]))
  simulate(@CurrentClaims() claims: { kind: string; tenantId?: string }, @Param('id') id: string, @Body() body: { version?: number; invoice_from?: string; invoice_to?: string; samples?: never[] }) {
    void body.samples;
    return this.campaigns.getOverBudget(this.requireTenant(claims), id, { limit: 1 }).then(() =>
      this.simulation.simulate(this.requireTenant(claims), id, {
        version: body?.version,
        invoice_from: String(body?.invoice_from ?? ''),
        invoice_to: String(body?.invoice_to ?? ''),
        samples: [],
      }));
  }

  @Post('campaigns/:id/over-budget/decline')
  @HttpCode(200)
  @UseGuards(new RolesGuard(CHECKER))
  async decline(@CurrentClaims() claims: { kind: string; tenantId?: string; staffUserId?: string }, @Param('id') id: string, @Body() body: { reason?: string }) {
    if (typeof body?.reason !== 'string' || body.reason.trim() === '') {
      throw new BadRequestException('a decline reason is required');
    }
    return this.budget.declineOverBudget(this.requireTenant(claims), claims.staffUserId!, id, body.reason);
  }
}
