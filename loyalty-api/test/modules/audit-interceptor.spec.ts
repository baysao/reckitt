import { describe, expect, it } from 'vitest';
import { ExecutionContext } from '@nestjs/common';
import { CallHandler } from '@nestjs/common';
import { firstValueFrom, of, throwError } from 'rxjs';
import { KyselyDatabase, KyselyTx, TenantAudit } from '../../src/common/tenancy/tenant-context';
import { AuditInterceptor, isAuditedRequest, KyselyAuditWriter } from '../../src/modules/audit/audit.interceptor';

/** The audit interceptor's record shape with a recording writer: no database. */

class RecordingWriter {
  readonly rows: TenantAudit[] = [];

  write(audit: TenantAudit): Promise<void> {
    this.rows.push(audit);
    return Promise.resolve();
  }
}

function fakeContext(request: Record<string, unknown>, statusCode = 201): ExecutionContext {
  return {
    switchToHttp: () => ({
      getRequest: () => request,
      getResponse: () => ({ statusCode }),
    }),
  } as unknown as ExecutionContext;
}

function runInterceptor(request: Record<string, unknown>, handler: CallHandler, statusCode?: number): { writer: RecordingWriter; result: Promise<unknown> } {
  const writer = new RecordingWriter();
  const interceptor = new AuditInterceptor({} as KyselyDatabase, writer as never);
  const result = firstValueFrom(interceptor.intercept(fakeContext(request, statusCode), handler));
  return { writer, result };
}

describe('isAuditedRequest', () => {
  it('records every admin mutation method', () => {
    expect(isAuditedRequest('POST', '/v1/settings', undefined)).toBe('MUTATION');
    expect(isAuditedRequest('PUT', '/v1/settings', undefined)).toBe('MUTATION');
    expect(isAuditedRequest('PATCH', '/v1/shops/m-1', undefined)).toBe('MUTATION');
    expect(isAuditedRequest('DELETE', '/v1/anything', undefined)).toBe('MUTATION');
  });

  it('records an export GET and nothing else', () => {
    expect(isAuditedRequest('GET', '/v1/reports/exports/weekly', undefined)).toBe('EXPORT');
    expect(isAuditedRequest('GET', '/v1/shops', { export: 'true' })).toBe('EXPORT');
    expect(isAuditedRequest('GET', '/v1/shops', undefined)).toBeNull();
    expect(isAuditedRequest('GET', '/v1/shops', { limit: '20' })).toBeNull();
  });
});

describe('AuditInterceptor', () => {
  const claims = { staffUserId: '01925a1e-7f3a-7000-8000-00000000a001', tenantId: '01925a1e-7f3a-7000-8000-00000000b002' };

  it('a mutation produces one row with the actor, subject and status', async () => {
    const request = { method: 'POST', originalUrl: '/v1/users', authClaims: claims };
    const { writer } = runInterceptor(request, { handle: () => of('created') }, 201);
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(writer.rows).toHaveLength(1);
    expect(writer.rows[0]).toEqual({
      tenantId: claims.tenantId,
      actorId: claims.staffUserId,
      action: 'MUTATION',
      subjectType: 'CONTROLLER',
      subjectId: '/v1/users',
      detail: { method: 'POST', path: '/v1/users', status_code: 201 },
    });
  });

  it('a plain read produces no rows', async () => {
    const request = { method: 'GET', originalUrl: '/v1/shops', query: { limit: '20' }, authClaims: claims };
    const { writer, result } = runInterceptor(request, { handle: () => of({ items: [] }) }, 200);
    await result;
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(writer.rows).toHaveLength(0);
  });

  it('an export GET records action EXPORT', async () => {
    const request = { method: 'GET', originalUrl: '/v1/reports/exports/weekly', authClaims: claims };
    const { writer } = runInterceptor(request, { handle: () => of('file') }, 200);
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(writer.rows).toHaveLength(1);
    expect(writer.rows[0].action).toBe('EXPORT');
    expect(writer.rows[0].detail).toMatchObject({ method: 'GET', status_code: 200 });
  });

  it('a failing mutation records the failure status and rethrows the error', async () => {
    const request = { method: 'PATCH', originalUrl: '/v1/shops/m-1', authClaims: claims };
    const { writer, result } = runInterceptor(request, { handle: () => throwError(() => ({ apiStatus: 409 })) });
    await expect(result).rejects.toMatchObject({ apiStatus: 409 });
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(writer.rows).toHaveLength(1);
    expect(writer.rows[0].detail).toMatchObject({ status_code: 409 });
  });

  it('a request without tenant claims records nothing (platform routes audit through platformOps)', async () => {
    const request = { method: 'POST', originalUrl: '/v1/platform/tenants', authClaims: { staffUserId: 'op-1', tenantId: '' } };
    const { writer } = runInterceptor(request, { handle: () => of('ok') }, 201);
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(writer.rows).toHaveLength(0);
  });

  it('a request with no claims at all records nothing', async () => {
    const request = { method: 'POST', originalUrl: '/v1/auth/otp/request' };
    const { writer } = runInterceptor(request, { handle: () => of('ok') }, 200);
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(writer.rows).toHaveLength(0);
  });
});

describe('KyselyAuditWriter', () => {
  it('writes the tenant audit row through the kernel on a tenant-bound transaction', async () => {
    const queries: { sql: string; parameters: readonly unknown[] }[] = [];
    const trx = {
      executeQuery: async (query: { sql: string; parameters: readonly unknown[] }) => {
        queries.push({ sql: query.sql, parameters: [...query.parameters] });
        return { rows: [] };
      },
    } as unknown as KyselyTx;
    const db = {
      transaction: () => ({
        execute: async (callback: (t: KyselyTx) => Promise<unknown>) => callback(trx),
      }),
    } as unknown as KyselyDatabase;

    const writer = new KyselyAuditWriter(db);
    await writer.write({
      tenantId: 'tenant-1',
      actorId: 'actor-1',
      action: 'MUTATION',
      subjectType: 'CONTROLLER',
      subjectId: '/v1/users',
      detail: { method: 'POST', status_code: 201 },
    });

    expect(queries[0].sql).toBe("select set_config('app.tenant_id', $1, true)");
    expect(queries[0].parameters).toEqual(['tenant-1']);
    expect(queries[1].sql).toContain('insert into audit_record');
    expect(queries[1].parameters).toContain('tenant-1');
    expect(queries[1].parameters).toContain('actor-1');
    expect(queries[1].parameters).toContain('MUTATION');
    expect(queries[1].parameters).toContain('CONTROLLER');
    expect(queries[1].parameters).toContain('/v1/users');
    expect(queries[1].parameters).toContain(JSON.stringify({ method: 'POST', status_code: 201 }));
  });
});
