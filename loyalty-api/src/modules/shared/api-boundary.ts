import {
  CanActivate,
  ExecutionContext,
  HttpException,
  Injectable,
  UnauthorizedException,
  createParamDecorator,
  Optional,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AccessTokenClaims, StaffAccessTokenClaims, verifyAccessToken } from '../../common/auth/tokens';
import { uuidv7 } from '../../common/tenancy/tenant-context';

/** The parts of the Express request and response the boundary touches, without an express type dependency. */
export interface BareRequest {
  readonly headers?: Record<string, string | string[] | undefined>;
}

export interface BareResponse {
  setHeader(name: string, value: string): unknown;
  status(code: number): { json(body: unknown): unknown };
}

/**
 * The HTTP boundary of the two 01-03 modules: the named-error to api.md
 * error-code map, the response envelope filter, and the bearer-token
 * guards. One owner for the mapping (api.md section 1) so the services
 * throw domain errors and never HTTP types.
 */

/** Kernel domain errors with their api.md code and HTTP status, keyed by class name. */
const DOMAIN_ERRORS: Record<string, { status: number; code: string }> = {
  RateLimitedError: { status: 429, code: 'RATE_LIMITED' },
  InvalidPhoneError: { status: 400, code: 'PHONE_INVALID' },
  OtpInvalidError: { status: 422, code: 'OTP_INVALID' },
  CredentialsInvalidError: { status: 401, code: 'CREDENTIALS_INVALID' },
  AccountLockedError: { status: 409, code: 'ACCOUNT_LOCKED' },
  TotpInvalidError: { status: 422, code: 'TOTP_INVALID' },
  PinInvalidError: { status: 422, code: 'PIN_INVALID' },
  PinWeakError: { status: 400, code: 'PIN_WEAK' },
  PinLockedError: { status: 409, code: 'PIN_LOCKED' },
};

/** An error carrying the api.md fields the envelope needs. */
export interface ApiCodedError {
  readonly apiStatus: number;
  readonly apiCode: string;
  readonly apiDetails?: readonly { field: string; issue: string }[];
}

export function apiError(status: number, code: string, details?: readonly { field: string; issue: string }[]): ApiCodedError {
  return { apiStatus: status, apiCode: code, apiDetails: details };
}

export function isApiCodedError(error: unknown): error is ApiCodedError & Error {
  return (
    typeof error === 'object' &&
    error !== null &&
    'apiCode' in error &&
    typeof (error as { apiCode?: unknown }).apiCode === 'string'
  );
}

function mapErrorToEnvelope(error: unknown): { status: number; body: Record<string, unknown> } | null {
  if (isApiCodedError(error)) {
    return {
      status: error.apiStatus,
      body: {
        code: error.apiCode,
        message: error.message,
        ...(error.apiDetails && error.apiDetails.length > 0 ? { details: error.apiDetails } : {}),
      },
    };
  }
  const mapped = DOMAIN_ERRORS[(error as Error).constructor?.name];
  if (mapped) {
    return { status: mapped.status, body: { code: mapped.code, message: (error as Error).message } };
  }
  return null;
}

/**
 * Formats every response as the api.md envelope: { code, message,
 * details?, request_id } with request_id mirrored in X-Request-Id. Nest's
 * own HttpExceptions keep their status and take an UPPER_SNAKE code
 * derived from the status reason (the Facts list covers the domain codes;
 * guard rejections carry no domain code).
 */
@Injectable()
export class ApiErrorFilter {
  catch(error: unknown, host: { switchToHttp: () => { getResponse: () => BareResponse } }): void {
    const response = host.switchToHttp().getResponse();
    const requestId = uuidv7();
    response.setHeader('X-Request-Id', requestId);

    const mapped = mapErrorToEnvelope(error);
    if (mapped) {
      response.status(mapped.status).json({ ...mapped.body, request_id: requestId });
      return;
    }
    if (error instanceof HttpException) {
      const status = error.getStatus();
      const message = typeof error.message === 'string' ? error.message : 'request failed';
      response
        .status(status)
        .json({ code: status === 404 ? 'NOT_FOUND' : 'VALIDATION', message, request_id: requestId });
      return;
    }
    // A 500 that hides its cause is a defect that compounds (L-006): the
    // underlying error goes to the server log with the request id.
    console.error(`[internal-error] ${requestId}`, error);
    response
      .status(500)
      .json({ code: 'INTERNAL', message: 'internal error', request_id: requestId });
  }
}

/**
 * Verifies the Bearer access token and attaches its typed claims to the
 * request as `authClaims`. Use before RolesGuard on staff routes.
 */
@Injectable()
export class AccessTokenGuard implements CanActivate {
  constructor(private readonly config: ConfigService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest();
    const bearer = bearerToken(request);
    if (!bearer) {
      throw new UnauthorizedException('missing bearer token');
    }
    const secret = this.config.get<string>('JWT_SECRET');
    if (!secret) {
      throw new UnauthorizedException('the access token secret is not configured');
    }
    request.authClaims = await verifyAccessToken(bearer, secret);
    return true;
  }
}

/** Throws ROLE_REQUIRED when the staff claims hold none of the required roles. */
function requireOneOf(claims: StaffAccessTokenClaims, required: readonly string[]): void {
  if (!required.some((role) => claims.roles.includes(role))) {
    const denied = apiError(403, 'ROLE_REQUIRED', [
      { field: 'roles', issue: `requires one of ${required.join(', ')}` },
    ]);
    throw Object.assign(new Error(`requires one of ${required.join(', ')}`), denied);
  }
}

/** Guard constructor arguments select the roles the route requires. */
@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private readonly required: readonly string[]) {}

  canActivate(context: ExecutionContext): boolean {
    const claims = context.switchToHttp().getRequest().authClaims as AccessTokenClaims | undefined;
    if (!claims || claims.kind !== 'staff') {
      throw new UnauthorizedException('a staff token is required');
    }
    requireOneOf(claims, this.required);
    return true;
  }
}

/** Platform console routes: a staff-kind token with PLATFORM_OPERATOR and no tenant. */
@Injectable()
export class PlatformOperatorGuard implements CanActivate {
  constructor(@Optional() private readonly required: readonly string[] = ['PLATFORM_OPERATOR']) {}

  canActivate(context: ExecutionContext): boolean {
    const claims = context.switchToHttp().getRequest().authClaims as AccessTokenClaims | undefined;
    if (!claims || claims.kind !== 'staff') {
      throw new UnauthorizedException('a staff token is required');
    }
    if (claims.tenantId !== '') {
      throw new UnauthorizedException('platform routes run without a tenant');
    }
    requireOneOf(claims, this.required);
    return true;
  }
}

export function bearerToken(request: BareRequest): string | null {
  const header = request.headers?.authorization;
  if (typeof header !== 'string' || !header.startsWith('Bearer ')) {
    return null;
  }
  const token = header.slice('Bearer '.length).trim();
  return token === '' ? null : token;
}

/** Reads the access token signing secret once, refusing to run without it. */
export function resolveJwtSecret(config: ConfigService): string {
  const secret = config.get<string>('JWT_SECRET');
  if (!secret) {
    throw new Error('JWT_SECRET is missing: access tokens cannot be signed without it');
  }
  return secret;
}

/** Typed access to the claims the AccessTokenGuard attached. */
export const CurrentClaims = createParamDecorator((_data: unknown, context: ExecutionContext): AccessTokenClaims => {
  return context.switchToHttp().getRequest().authClaims;
});
