import { CallHandler, ExecutionContext, Inject, Injectable, NestInterceptor } from '@nestjs/common';
import { Observable, tap } from 'rxjs';
import { APP_DB } from '../../common/common.module';
import { KyselyDatabase, TenantAudit, withTenantTransaction, writeTenantAudit } from '../../common/tenancy/tenant-context';

/**
 * The audit interceptor (spec section 12, plan Task 2): every admin
 * mutation and every export that passes the tenancy and identity
 * controllers lands an audit_record row through the kernel's tenant
 * audit writer. Plain reads record nothing. Platform routes carry no
 * tenant and are audited by platformOps(...) inside the console
 * service, so they are skipped here; master-data audits in its services
 * with domain-shaped rows.
 */

/** Injection token for the writer behind the interceptor. */
export const AUDIT_WRITER = 'AUDIT_INTERCEPTOR_WRITER';

/** The write seam: tests inject a recorder; production writes through the kernel. */
export interface AuditWriter {
  write(audit: TenantAudit): Promise<void>;
}

export class KyselyAuditWriter implements AuditWriter {
  constructor(private readonly db: KyselyDatabase) {}

  write(audit: TenantAudit): Promise<void> {
    return withTenantTransaction(this.db, audit.tenantId, (trx) => writeTenantAudit(trx, audit));
  }
}

export type AuditedRequestKind = 'MUTATION' | 'EXPORT';

const MUTATION_METHODS = ['POST', 'PUT', 'PATCH', 'DELETE'];

/**
 * The pure routing decision: POST/PUT/PATCH/DELETE is a MUTATION; a GET
 * is an EXPORT when its path carries an export segment (for example
 * /v1/reports/exports) or the query sets export=true. Everything else is
 * a read and records nothing.
 */
export function isAuditedRequest(method: string, path: string, query: Record<string, unknown> | undefined): AuditedRequestKind | null {
  const upper = method.toUpperCase();
  if (MUTATION_METHODS.includes(upper)) {
    return 'MUTATION';
  }
  if (upper === 'GET') {
    const exportPath = /(^|\/)exports?(\/|$)/i.test(path);
    const exportQuery = query?.export === 'true' || query?.export === true;
    if (exportPath || exportQuery) {
      return 'EXPORT';
    }
  }
  return null;
}

function statusFromError(error: unknown): number {
  const getStatus = (error as { getStatus?: unknown }).getStatus;
  if (typeof getStatus === 'function') {
    return (getStatus as () => number).call(error);
  }
  const apiStatus = (error as { apiStatus?: unknown }).apiStatus;
  if (typeof apiStatus === 'number') {
    return apiStatus;
  }
  return 500;
}

interface AuditRequest {
  readonly method?: string;
  readonly originalUrl?: string;
  readonly url?: string;
  readonly query?: Record<string, unknown>;
  readonly authClaims?: { readonly staffUserId?: string; readonly tenantId?: string };
}

@Injectable()
export class AuditInterceptor implements NestInterceptor {
  constructor(
    @Inject(APP_DB) private readonly db: KyselyDatabase,
    @Inject(AUDIT_WRITER) private readonly writer: AuditWriter,
  ) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const http = context.switchToHttp();
    const request = http.getRequest<AuditRequest>();
    const path = String(request.originalUrl ?? request.url ?? '');
    const action = isAuditedRequest(request.method ?? 'GET', path, request.query);
    if (!action) {
      return next.handle();
    }
    const claims = request.authClaims;
    // audit_record is a tenant table under row level security; platform
    // mutations audit through platformOps and unauthenticated requests
    // have no actor to record.
    if (!claims || claims.tenantId === '' || !claims.staffUserId) {
      return next.handle();
    }
    const write = (statusCode: number) => {
      this.writer
        .write({
          tenantId: claims.tenantId as string,
          actorId: claims.staffUserId as string,
          action,
          subjectType: 'CONTROLLER',
          subjectId: path,
          detail: { method: request.method ?? 'GET', path, status_code: statusCode },
        })
        .catch((error: unknown) => {
          console.error('audit interceptor write failed', error);
        });
    };
    return next.handle().pipe(
      tap({
        next: () => write(http.getResponse<{ statusCode?: number }>()?.statusCode ?? 0),
        error: (error: unknown) => write(statusFromError(error)),
      }),
    );
  }
}
