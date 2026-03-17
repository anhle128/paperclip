import { Module } from '@nestjs/common';

import { ISSUE_REPO } from '../../core/ports/index.js';
import { DrizzleIssueRepository } from '../../infrastructure/database/index.js';
import { IssuesController } from './issues.controller.js';
import { IssuesService } from './issues.service.js';

@Module({
  controllers: [IssuesController],
  providers: [
    IssuesService,
    { provide: ISSUE_REPO, useClass: DrizzleIssueRepository },
  ],
  exports: [IssuesService],
})
export class IssuesModule {}
