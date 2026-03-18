import { Module } from '@nestjs/common';

import { ISSUE_REPO } from '../../core/ports/index.js';
import { DrizzleIssueRepository } from '../../infrastructure/database/drizzle-issue.repository.js';
import { DrizzleIssueCheckoutRepository } from '../../infrastructure/database/drizzle-issue-checkout.repository.js';
import { DrizzleIssueAttachmentRepository } from '../../infrastructure/database/drizzle-issue-attachment.repository.js';
import { IssuesController } from './issues.controller.js';
import { IssuesCheckoutController } from './issues-checkout.controller.js';
import { IssuesAttachmentController } from './issues-attachment.controller.js';
import { IssuesLabelsController } from './issues-labels.controller.js';
import { IssuesDocumentsController } from './issues-documents.controller.js';
import { IssuesCommentsController } from './issues-comments.controller.js';
import { IssuesApprovalsController } from './issues-approvals.controller.js';
import { IssuesExtrasController } from './issues-extras.controller.js';
import { IssuesService } from './issues.service.js';
import { IssuesCheckoutService } from './issues-checkout.service.js';
import { IssuesAttachmentService } from './issues-attachment.service.js';
import { IssuesLabelsService } from './issues-labels.service.js';
import { IssuesDocumentsService } from './issues-documents.service.js';
import { IssuesCommentsService } from './issues-comments.service.js';
import { IssuesApprovalsService } from './issues-approvals.service.js';
import { IssuesExtrasService } from './issues-extras.service.js';

/**
 * Composite provider that delegates to three separate repository classes.
 * This lets NestJS inject a single ISSUE_REPO token while keeping
 * checkout/attachment/CRUD logic in separate, manageable files.
 */
const issueRepoProvider = {
  provide: ISSUE_REPO,
  useFactory: (
    crud: DrizzleIssueRepository,
    checkout: DrizzleIssueCheckoutRepository,
    attachment: DrizzleIssueAttachmentRepository,
  ) => ({
    // CRUD from main repo
    findByCompany: crud.findByCompany.bind(crud),
    findById: crud.findById.bind(crud),
    findByIdentifier: crud.findByIdentifier.bind(crud),
    create: crud.create.bind(crud),
    update: crud.update.bind(crud),
    delete: crud.delete.bind(crud),
    createInTransaction: crud.createInTransaction.bind(crud),
    updateInTransaction: crud.updateInTransaction.bind(crud),
    assertAssignableAgent: crud.assertAssignableAgent.bind(crud),
    assertAssignableUser: crud.assertAssignableUser.bind(crud),
    getDefaultCompanyGoal: crud.getDefaultCompanyGoal.bind(crud),
    getProjectExecutionWorkspacePolicy: crud.getProjectExecutionWorkspacePolicy.bind(crud),
    // Checkout/release from checkout repo
    checkout: checkout.checkout.bind(checkout),
    release: checkout.release.bind(checkout),
    // Attachments from attachment repo
    listAttachments: attachment.listAttachments.bind(attachment),
    getAttachmentById: attachment.getAttachmentById.bind(attachment),
    createAttachment: attachment.createAttachment.bind(attachment),
    removeAttachment: attachment.removeAttachment.bind(attachment),
  }),
  inject: [DrizzleIssueRepository, DrizzleIssueCheckoutRepository, DrizzleIssueAttachmentRepository],
};

@Module({
  controllers: [IssuesController, IssuesCheckoutController, IssuesAttachmentController, IssuesLabelsController, IssuesDocumentsController, IssuesCommentsController, IssuesApprovalsController, IssuesExtrasController],
  providers: [
    DrizzleIssueRepository,
    DrizzleIssueCheckoutRepository,
    DrizzleIssueAttachmentRepository,
    issueRepoProvider,
    IssuesService,
    IssuesCheckoutService,
    IssuesAttachmentService,
    IssuesLabelsService,
    IssuesDocumentsService,
    IssuesCommentsService,
    IssuesApprovalsService,
    IssuesExtrasService,
  ],
  exports: [IssuesService, IssuesCheckoutService, IssuesAttachmentService, IssuesLabelsService, IssuesDocumentsService, IssuesCommentsService, IssuesApprovalsService, IssuesExtrasService],
})
export class IssuesModule {}
