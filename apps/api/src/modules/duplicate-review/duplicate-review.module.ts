import { Module } from '@nestjs/common';
import { DuplicateReviewController } from './duplicate-review.controller.js';
import { DuplicateReviewService } from './duplicate-review.service.js';

@Module({
  controllers: [DuplicateReviewController],
  providers: [DuplicateReviewService],
  exports: [DuplicateReviewService],
})
export class DuplicateReviewModule {}
