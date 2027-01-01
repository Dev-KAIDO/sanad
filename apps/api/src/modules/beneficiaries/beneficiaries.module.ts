import { Module } from '@nestjs/common';
import { DuplicateReviewModule } from '../duplicate-review/duplicate-review.module.js';
import { BeneficiariesController } from './beneficiaries.controller.js';
import { BeneficiariesService } from './beneficiaries.service.js';

@Module({
  imports: [DuplicateReviewModule],
  controllers: [BeneficiariesController],
  providers: [BeneficiariesService],
  exports: [BeneficiariesService],
})
export class BeneficiariesModule {}
