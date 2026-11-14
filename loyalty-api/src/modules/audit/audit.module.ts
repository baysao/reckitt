import { Module, Provider } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { APP_DB, CommonModule } from '../../common/common.module';
import { KyselyDatabase } from '../../common/tenancy/tenant-context';
import { AuditInterceptor, AUDIT_WRITER, AuditWriter, KyselyAuditWriter } from './audit.interceptor';
import { AuditArchiveJob, AUDIT_ARCHIVE_STORE, AuditArchiveStore, buildArchiveStore } from './archive.job';

/**
 * Audit (spec src/modules/audit): the interceptor that records every
 * admin mutation and export as an audit_record row, and the 23:00
 * archive job that copies the day's rows to the write-once bucket under
 * the singleton key archive:{date}. The platform audit read lives in the
 * tenancy console (GET /v1/platform/audit) where the route already is.
 */

const auditWriterProvider: Provider = {
  provide: AUDIT_WRITER,
  inject: [APP_DB],
  useFactory: (db: KyselyDatabase): AuditWriter => new KyselyAuditWriter(db),
};

const archiveStoreProvider: Provider = {
  provide: AUDIT_ARCHIVE_STORE,
  inject: [ConfigService],
  useFactory: (config: ConfigService): AuditArchiveStore => buildArchiveStore(config),
};

@Module({
  imports: [CommonModule],
  providers: [auditWriterProvider, archiveStoreProvider, AuditInterceptor, AuditArchiveJob],
  exports: [auditWriterProvider, AuditInterceptor, AuditArchiveJob],
})
export class AuditModule {}
