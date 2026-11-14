import { BadRequestException, Body, Controller, Get, HttpCode, Param, Post, Put, Req, UseGuards, UseFilters, UseInterceptors } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { AccessTokenGuard, ApiErrorFilter, BareRequest, CurrentClaims, bearerToken } from '../shared/api-boundary';
import { AuditInterceptor } from '../audit/audit.interceptor';
import { ShopIdentityService } from './shop-identity.service';
import { LinkingService } from './linking.service';
import { StaffService } from './staff.service';
import { AccessTokenClaims } from '../../common/auth/tokens';
import { OtpInvalidError } from '../../common/auth/otp';

/**
 * The api.md section 2 surface: OTP login, refresh and logout, staff
 * login steps, the membership switcher, the shop /v1/me surface and the
 * two linking routes. Handlers only check the request shape and pass
 * domain questions to the services; the shared filter formats every
 * error as the api.md envelope. The audit interceptor records
 * tenant-scoped mutations (the unauthenticated login routes carry no
 * claims and record nothing).
 */
@ApiTags('identity')
@Controller()
@UseFilters(new ApiErrorFilter())
@UseInterceptors(AuditInterceptor)
export class AuthController {
  constructor(
    private readonly identity: ShopIdentityService,
    private readonly linking: LinkingService,
    private readonly staff: StaffService,
  ) {}

  /* ------------------------- auth ------------------------- */

  @Post('auth/otp/request')
  @HttpCode(200)
  async otpRequest(@Body() body: { phone?: string; channel?: string; device_id?: string; purpose?: string }) {
    if (typeof body.phone !== 'string' || body.phone.trim() === '') {
      throw new BadRequestException('phone is required');
    }
    if (body.channel !== 'SMS' && body.channel !== 'ZNS') {
      throw new BadRequestException('channel must be SMS or ZNS');
    }
    return this.identity.requestOtp({ phone: body.phone, device_id: body.device_id, purpose: body.purpose }, new Date());
  }

  @Post('auth/otp/verify')
  @HttpCode(200)
  async otpVerify(@Body() body: { request_id?: string; code?: string; phone?: string; device_id?: string; device_name?: string }) {
    if (typeof body.request_id !== 'string' || typeof body.code !== 'string' || typeof body.device_id !== 'string') {
      throw new BadRequestException('request_id, code and device_id are required');
    }
    if (typeof body.phone !== 'string' || body.phone.trim() === '') {
      throw new BadRequestException('phone is required so the identity can be created when it does not exist yet');
    }
    if (!/^\d{6}$/.test(body.code)) {
      throw new OtpInvalidError('the one-time code is six digits');
    }
    return this.identity.verifyOtp(
      { request_id: body.request_id, code: body.code, phone: body.phone, device_id: body.device_id, device_name: body.device_name },
      new Date(),
    );
  }

  @Post('auth/refresh')
  @HttpCode(200)
  async refresh(@Req() request: BareRequest, @Body() body: { refresh_token?: string; device_id?: string; tenant_id?: string }) {
    return this.identity.refreshSession(bearerToken(request), body, new Date());
  }

  @Post('auth/logout')
  @HttpCode(204)
  async logout(@Body() body: { refresh_token?: string }) {
    if (typeof body.refresh_token !== 'string' || body.refresh_token === '') {
      throw new BadRequestException('refresh_token is required');
    }
    await this.identity.logout(body.refresh_token, new Date());
  }

  @Post('auth/staff/login')
  @HttpCode(200)
  staffLogin(@Body() body: { email?: string; password?: string }) {
    if (typeof body.email !== 'string' || typeof body.password !== 'string') {
      throw new BadRequestException('email and password are required');
    }
    return this.staff.staffLogin({ email: body.email, password: body.password }, new Date());
  }

  @Post('auth/staff/mfa')
  @HttpCode(200)
  staffMfa(@Body() body: { mfa_token?: string; totp?: string; device_id?: string }) {
    if (typeof body.mfa_token !== 'string' || typeof body.totp !== 'string') {
      throw new BadRequestException('mfa_token and totp are required');
    }
    return this.staff.staffMfa({ mfa_token: body.mfa_token, totp: body.totp, device_id: body.device_id }, new Date());
  }

  /* ------------------- memberships and switch ------------------- */

  @Get('me/memberships')
  async memberships(@Req() request: BareRequest) {
    const principal = await this.identity.resolveSessionPrincipal(bearerToken(request), new Date());
    return this.identity.getMemberships(principal, new Date());
  }

  @Post('session/switch')
  @HttpCode(200)
  async sessionSwitch(@Req() request: BareRequest, @Body() body: { membership_id?: string; tenant_id?: string }) {
    const principal = await this.identity.resolveSessionPrincipal(bearerToken(request), new Date());
    return this.identity.switchSession(principal, body, new Date());
  }

  /* --------------------------- me --------------------------- */

  @Get('me')
  @UseGuards(AccessTokenGuard)
  async me(@CurrentClaims() claims: AccessTokenClaims) {
    if (claims.kind !== 'shop') {
      throw new BadRequestException('GET /v1/me is a shop route');
    }
    return this.identity.getMe({ kind: 'shop', shopIdentityId: claims.shopIdentityId, membershipId: claims.membershipId });
  }

  @Put('me/pin')
  @HttpCode(204)
  @UseGuards(AccessTokenGuard)
  async putPin(@CurrentClaims() claims: AccessTokenClaims, @Body() body: { current_pin?: string; new_pin?: string }) {
    if (claims.kind !== 'shop') {
      throw new BadRequestException('PUT /v1/me/pin is a shop route');
    }
    if (typeof body.new_pin !== 'string') {
      throw new BadRequestException('new_pin is required');
    }
    await this.identity.putPin({ shopIdentityId: claims.shopIdentityId }, { current_pin: body.current_pin, new_pin: body.new_pin }, new Date());
  }

  @Post('me/pin/reset')
  @HttpCode(204)
  @UseGuards(AccessTokenGuard)
  async resetPin(@CurrentClaims() claims: AccessTokenClaims, @Body() body: { otp_request_id?: string; code?: string; new_pin?: string }) {
    if (claims.kind !== 'shop') {
      throw new BadRequestException('POST /v1/me/pin/reset is a shop route');
    }
    if (typeof body.otp_request_id !== 'string' || typeof body.code !== 'string' || typeof body.new_pin !== 'string') {
      throw new BadRequestException('otp_request_id, code and new_pin are required');
    }
    await this.identity.resetPin({ shopIdentityId: claims.shopIdentityId }, { otp_request_id: body.otp_request_id, code: body.code, new_pin: body.new_pin }, new Date());
  }

  @Put('me/devices/:deviceId')
  @HttpCode(204)
  @UseGuards(AccessTokenGuard)
  async putDevice(@CurrentClaims() claims: AccessTokenClaims, @Param('deviceId') deviceId: string, @Body() body: { push_token?: string; biometric_enabled?: boolean }) {
    if (claims.kind !== 'shop') {
      throw new BadRequestException('PUT /v1/me/devices is a shop route');
    }
    await this.identity.putDevice({ shopIdentityId: claims.shopIdentityId }, deviceId, body);
  }

  /* -------------------------- link -------------------------- */

  @Post('link/self-register')
  @HttpCode(200)
  async selfRegister(@Req() request: BareRequest, @Body() body: { tenant_code?: string; store_name?: string; address?: string; distributor_customer_code?: string }) {
    if (typeof body.tenant_code !== 'string' || typeof body.store_name !== 'string') {
      throw new BadRequestException('tenant_code and store_name are required');
    }
    const principal = await this.identity.resolveSessionPrincipal(bearerToken(request), new Date());
    if (principal.kind !== 'shop') {
      throw new BadRequestException('linking is a shop route');
    }
    return this.linking.selfRegister(principal.subjectId, {
      tenant_code: body.tenant_code,
      store_name: body.store_name,
      address: body.address,
      distributor_customer_code: body.distributor_customer_code,
    });
  }

  @Post('link/confirm')
  @HttpCode(200)
  async linkConfirm(@Req() request: BareRequest, @Body() body: { link_request_id?: string; code?: string; consent?: boolean }) {
    if (typeof body.link_request_id !== 'string' || typeof body.code !== 'string') {
      throw new BadRequestException('link_request_id and code are required');
    }
    const principal = await this.identity.resolveSessionPrincipal(bearerToken(request), new Date());
    if (principal.kind !== 'shop') {
      throw new BadRequestException('linking is a shop route');
    }
    return this.linking.confirmLink(principal.subjectId, { link_request_id: body.link_request_id, code: body.code, consent: body.consent }, new Date());
  }
}
