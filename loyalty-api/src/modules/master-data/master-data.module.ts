import { Module } from '@nestjs/common';
import { CommonModule } from '../../common/common.module';
import { MasterDataController } from './master-data.controller';
import { DistributorsService } from './distributors.service';
import { MappingService } from './mapping.service';
import { MembershipImportService } from './imports/membership-import.service';
import { RoutesService } from './routes.service';
import { ShopsService } from './shops.service';
import { SkuOwnershipService } from './sku.service';

/**
 * Master data (spec src/modules/master-data): shops and memberships,
 * distributor customer-code mappings with the UNMAPPED requeue seam, SKU
 * ownership over the platform catalogue, route plans, and the Excel/CSV
 * membership import with per-row errors. Mutations audit themselves via
 * the kernel's tenant audit writer.
 */
@Module({
  imports: [CommonModule],
  controllers: [MasterDataController],
  providers: [ShopsService, DistributorsService, MappingService, SkuOwnershipService, RoutesService, MembershipImportService],
  exports: [ShopsService, MappingService, SkuOwnershipService, RoutesService, MembershipImportService],
})
export class MasterDataModule {}
