import { Module } from '@nestjs/common';

import { APPROVAL_REPO } from '../../core/ports/index.js';
import { DrizzleApprovalRepository } from '../../infrastructure/database/index.js';
import { ApprovalsController } from './approvals.controller.js';
import { ApprovalsService } from './approvals.service.js';

@Module({
  controllers: [ApprovalsController],
  providers: [
    ApprovalsService,
    { provide: APPROVAL_REPO, useClass: DrizzleApprovalRepository },
  ],
  exports: [ApprovalsService],
})
export class ApprovalsModule {}
