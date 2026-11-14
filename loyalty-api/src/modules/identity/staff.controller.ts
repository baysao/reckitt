import { BadRequestException, Body, Controller, Get, Param, Patch, Post, UseFilters, UseGuards, UseInterceptors } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { uuidv7 } from '../../common/tenancy/tenant-context';
import { AccessTokenGuard, ApiErrorFilter, CurrentClaims, RolesGuard } from '../shared/api-boundary';
import { AuditInterceptor } from '../audit/audit.interceptor';
import { AccessTokenClaims } from '../../common/auth/tokens';
import { StaffService } from './staff.service';

/**
 * The staff users and the shared approvals surface: GET/POST /v1/users
 * and PATCH /v1/users/{id} from api.md section 13, and the
 * /v1/approvals routes from section 7 limited to the two kinds phase 1
 * stores (settings changes and user role changes). Maker routes require
 * SUPER_ADMIN; approve and reject require a checker role, checked again
 * inside the service against staff_role. Every mutation also lands an
 * audit_record row through the audit interceptor.
 */
@ApiTags('tenancy-admin')
@Controller()
@UseFilters(new ApiErrorFilter())
@UseGuards(AccessTokenGuard)
@UseInterceptors(AuditInterceptor)
export class StaffController {
  constructor(private readonly staff: StaffService) {}

  @Get('users')
  @UseGuards(new RolesGuard(['SUPER_ADMIN']))
  listUsers(@CurrentClaims() claims: AccessTokenClaims) {
    return this.staff.listUsers(this.requireStaff(claims).tenantId);
  }

  @Post('users')
  @UseGuards(new RolesGuard(['SUPER_ADMIN']))
  async createUser(@CurrentClaims() claims: AccessTokenClaims, @Body() body: { email?: string; name?: string; roles?: string[] }) {
    if (typeof body.email !== 'string' || typeof body.name !== 'string' || !Array.isArray(body.roles)) {
      throw new BadRequestException('email, name and roles are required');
    }
    return this.staff.createUser(this.requireStaff(claims).tenantId, this.requireStaff(claims).staffUserId, { email: body.email, name: body.name, roles: body.roles });
  }

  @Patch('users/:userId')
  @UseGuards(new RolesGuard(['SUPER_ADMIN']))
  async patchUser(@CurrentClaims() claims: AccessTokenClaims, @Param('userId') userId: string, @Body() body: { roles?: string[]; active?: boolean }) {
    if (body.roles === undefined && body.active === undefined) {
      throw new BadRequestException('roles or active are required');
    }
    return this.staff.submitUserChange(this.requireStaff(claims).tenantId, this.requireStaff(claims).staffUserId, userId, { roles: body.roles, active: body.active }, uuidv7());
  }

  @Get('approvals')
  @UseGuards(new RolesGuard(['SUPER_ADMIN', 'TM_MAKER', 'TM_CHECKER', 'FINANCE', 'SUPPORT', 'AUDITOR']))
  listApprovals(@CurrentClaims() claims: AccessTokenClaims) {
    return this.staff.listApprovals(this.requireStaff(claims).tenantId);
  }

  @Post('approvals/:approvalId/approve')
  async approve(@CurrentClaims() claims: AccessTokenClaims, @Param('approvalId') approvalId: string) {
    return this.staff.approveApproval(this.requireStaff(claims).tenantId, this.requireStaff(claims).staffUserId, approvalId, new Date());
  }

  @Post('approvals/:approvalId/reject')
  async reject(@CurrentClaims() claims: AccessTokenClaims, @Param('approvalId') approvalId: string, @Body() body: { reason?: string }) {
    return this.staff.rejectApproval(this.requireStaff(claims).tenantId, this.requireStaff(claims).staffUserId, approvalId, body.reason, new Date());
  }

  private requireStaff(claims: AccessTokenClaims): { tenantId: string; staffUserId: string } {
    if (claims.kind !== 'staff' || claims.tenantId === '') {
      throw new BadRequestException('a tenant-scoped staff token is required');
    }
    return { tenantId: claims.tenantId, staffUserId: claims.staffUserId };
  }
}
