import { BadRequestException, Body, Controller, Get, HttpCode, Param, Patch, Post, Put, Query, UploadedFile, UseFilters, UseGuards, UseInterceptors } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { FileInterceptor } from '@nestjs/platform-express';
import { AccessTokenGuard, ApiErrorFilter, CurrentClaims, RolesGuard } from '../shared/api-boundary';
import { AccessTokenClaims } from '../../common/auth/tokens';
import { ShopsService } from './shops.service';
import { MappingService } from './mapping.service';
import { RoutesService } from './routes.service';
import { SkuOwnershipService } from './sku.service';
import { MembershipImportService, UploadedImportFile } from './imports/membership-import.service';

/**
 * The master-data surface (api.md section 10, minus the field-sales
 * routes that belong to phase 9). Shops GET and mappings GET/POST are
 * staff routes; imports, shop patches, sku ownership and routes are
 * Super Admin. Every mutation audits itself in its service through the
 * kernel's tenant audit writer, so this controller carries no generic
 * audit interceptor.
 */

/** The staff roles every read and mapping write accepts (mirrors the settings GET list). */
const STAFF_ROLES = ['SUPER_ADMIN', 'TM_MAKER', 'TM_CHECKER', 'FINANCE', 'SUPPORT', 'AUDITOR'] as const;
const IMPORT_MAX_BYTES = 10 * 1024 * 1024;

@ApiTags('master-data')
@Controller()
@UseFilters(new ApiErrorFilter())
@UseGuards(AccessTokenGuard)
export class MasterDataController {
  constructor(
    private readonly shops: ShopsService,
    private readonly mappings: MappingService,
    private readonly routes: RoutesService,
    private readonly skus: SkuOwnershipService,
    private readonly imports: MembershipImportService,
  ) {}

  /* ----------------------------- shops ----------------------------- */

  @Get('shops')
  @UseGuards(new RolesGuard([...STAFF_ROLES]))
  listShops(
    @CurrentClaims() claims: AccessTokenClaims,
    @Query() query: { cursor?: string; limit?: string; q?: string; tier?: string; status?: string },
  ) {
    const tenant = this.requireTenant(claims);
    return this.shops.listShops(
      tenant.tenantId,
      {
        cursor: query.cursor,
        limit: query.limit !== undefined ? Number(query.limit) : undefined,
        q: query.q,
        tier: query.tier,
        status: query.status,
      },
      new Date(),
    );
  }

  @Patch('shops/:membershipId')
  @UseGuards(new RolesGuard(['SUPER_ADMIN']))
  patchShop(
    @CurrentClaims() claims: AccessTokenClaims,
    @Param('membershipId') membershipId: string,
    @Body() body: { status?: string; territory_id?: string | null },
  ) {
    if (body.status === undefined && body.territory_id === undefined) {
      throw new BadRequestException('status or territory_id is required');
    }
    const tenant = this.requireTenant(claims);
    return this.shops.updateShop(tenant.tenantId, tenant.staffUserId, membershipId, body);
  }

  /* ---------------------------- imports ---------------------------- */

  @Post('shops/imports')
  @HttpCode(202)
  @UseGuards(new RolesGuard(['SUPER_ADMIN']))
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: IMPORT_MAX_BYTES } }))
  importShops(@CurrentClaims() claims: AccessTokenClaims, @UploadedFile() file: unknown) {
    const uploaded = file as UploadedImportFile | undefined;
    if (!uploaded || !uploaded.buffer) {
      throw new BadRequestException('a multipart file field named "file" is required');
    }
    const tenant = this.requireTenant(claims);
    return this.imports.startImport(tenant.tenantId, tenant.staffUserId, {
      originalname: uploaded.originalname,
      mimetype: uploaded.mimetype,
      buffer: uploaded.buffer,
    });
  }

  @Get('shops/imports/:importId')
  @UseGuards(new RolesGuard(['SUPER_ADMIN']))
  getImport(@CurrentClaims() claims: AccessTokenClaims, @Param('importId') importId: string) {
    return this.imports.getImport(this.requireTenant(claims).tenantId, importId);
  }

  /* ---------------------------- mappings --------------------------- */

  @Get('shops/mappings')
  @UseGuards(new RolesGuard([...STAFF_ROLES]))
  listMappings(@CurrentClaims() claims: AccessTokenClaims) {
    return this.mappings.listMappings(this.requireTenant(claims).tenantId);
  }

  @Post('shops/mappings')
  @UseGuards(new RolesGuard([...STAFF_ROLES]))
  createMapping(
    @CurrentClaims() claims: AccessTokenClaims,
    @Body() body: { distributor_id?: string; customer_code?: string; membership_id?: string },
  ) {
    if (typeof body.distributor_id !== 'string' || typeof body.customer_code !== 'string' || typeof body.membership_id !== 'string') {
      throw new BadRequestException('distributor_id, customer_code and membership_id are required');
    }
    const tenant = this.requireTenant(claims);
    return this.mappings.createMapping(tenant.tenantId, tenant.staffUserId, {
      distributor_id: body.distributor_id,
      customer_code: body.customer_code,
      membership_id: body.membership_id,
    });
  }

  /* ------------------------- sku ownership ------------------------- */

  @Get('skus/ownership')
  @UseGuards(new RolesGuard(['SUPER_ADMIN']))
  listOwnership(@CurrentClaims() claims: AccessTokenClaims) {
    return this.skus.listOwnership(this.requireTenant(claims).tenantId);
  }

  @Post('skus/ownership')
  @UseGuards(new RolesGuard(['SUPER_ADMIN']))
  setOwnership(@CurrentClaims() claims: AccessTokenClaims, @Body() body: { sku?: string; name?: string; barcode?: string; owned?: boolean }) {
    if (typeof body.sku !== 'string' || body.sku.trim() === '' || typeof body.owned !== 'boolean') {
      throw new BadRequestException('sku and owned are required (owned is a boolean)');
    }
    const tenant = this.requireTenant(claims);
    return this.skus.setOwnership(tenant.tenantId, tenant.staffUserId, { sku: body.sku, name: body.name, barcode: body.barcode, owned: body.owned });
  }

  /* ----------------------------- routes ---------------------------- */

  @Get('routes/:repId')
  @UseGuards(new RolesGuard(['SUPER_ADMIN']))
  getRoute(@CurrentClaims() claims: AccessTokenClaims, @Param('repId') repId: string) {
    return this.routes.getRoute(this.requireTenant(claims).tenantId, repId);
  }

  @Put('routes/:repId')
  @UseGuards(new RolesGuard(['SUPER_ADMIN']))
  putRoute(@CurrentClaims() claims: AccessTokenClaims, @Param('repId') repId: string, @Body() body: { days?: { visit_date?: string; membership_ids?: string[] }[] }) {
    if (!Array.isArray(body.days)) {
      throw new BadRequestException('days is required');
    }
    const tenant = this.requireTenant(claims);
    return this.routes.putRoute(
      tenant.tenantId,
      tenant.staffUserId,
      repId,
      body.days.map((day) => ({ visit_date: String(day.visit_date ?? ''), membership_ids: Array.isArray(day.membership_ids) ? day.membership_ids : [] })),
    );
  }

  private requireTenant(claims: AccessTokenClaims): { tenantId: string; staffUserId: string } {
    if (claims.kind !== 'staff' || claims.tenantId === '') {
      throw new BadRequestException('a tenant-scoped staff token is required');
    }
    return { tenantId: claims.tenantId, staffUserId: claims.staffUserId };
  }
}

