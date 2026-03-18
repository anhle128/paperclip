import {
  Body,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  Inject,
  NotFoundException,
  Param,
  Put,
  Res,
  UsePipes,
} from '@nestjs/common';
import type { Response } from 'express';

import { CompanyMemberGuard } from '../../common/guards/company-member.guard.js';
import { CurrentActor } from '../../common/decorators/current-actor.decorator.js';
import { ZodValidationPipe } from '../../common/pipes/index.js';
import type { Actor } from '../../common/types/actor.types.js';
import { IssuesService } from './issues.service.js';
import { IssuesDocumentsService } from './issues-documents.service.js';
import { upsertIssueDocumentSchema, type UpsertIssueDocumentDto } from './dto/upsert-issue-document.dto.js';

@Controller()
export class IssuesDocumentsController {
  constructor(
    @Inject(IssuesService) private readonly issuesService: IssuesService,
    @Inject(IssuesDocumentsService) private readonly docsService: IssuesDocumentsService,
  ) {}

  /** GET /issues/:id/documents — list all documents for an issue */
  @Get('issues/:id/documents')
  async listDocuments(@Param('id') id: string, @CurrentActor() actor: Actor) {
    const issue = await this.issuesService.getById(id, actor);
    CompanyMemberGuard.assertCompanyAccess(actor, issue.companyId);
    return this.docsService.listDocuments(issue.id);
  }

  /** GET /issues/:id/documents/:key — get a single document by key */
  @Get('issues/:id/documents/:key')
  async getDocument(@Param('id') id: string, @Param('key') key: string, @CurrentActor() actor: Actor) {
    const issue = await this.issuesService.getById(id, actor);
    CompanyMemberGuard.assertCompanyAccess(actor, issue.companyId);
    const doc = await this.docsService.getDocumentByKey(issue.id, key);
    if (!doc) throw new NotFoundException('Document not found');
    return doc;
  }

  /** PUT /issues/:id/documents/:key — create or update a document */
  @Put('issues/:id/documents/:key')
  @UsePipes(new ZodValidationPipe(upsertIssueDocumentSchema))
  async upsertDocument(
    @Param('id') id: string,
    @Param('key') key: string,
    @Body() dto: UpsertIssueDocumentDto,
    @CurrentActor() actor: Actor,
    @Res() res: Response,
  ) {
    const issue = await this.issuesService.getById(id, actor);
    CompanyMemberGuard.assertCompanyAccess(actor, issue.companyId);

    const result = await this.docsService.upsertDocument(issue.id, key, dto, actor);
    const doc = result.document as Record<string, unknown>;

    await this.docsService.logDocumentActivity(
      result.companyId,
      issue.id,
      result.created ? 'issue.document_created' : 'issue.document_updated',
      {
        key: doc.key,
        documentId: doc.id,
        title: doc.title,
        format: doc.format,
        revisionNumber: doc.latestRevisionNumber,
      },
      actor,
    );

    res.status(result.created ? 201 : 200).json(doc);
  }

  /** GET /issues/:id/documents/:key/revisions — list revision history */
  @Get('issues/:id/documents/:key/revisions')
  async listRevisions(@Param('id') id: string, @Param('key') key: string, @CurrentActor() actor: Actor) {
    const issue = await this.issuesService.getById(id, actor);
    CompanyMemberGuard.assertCompanyAccess(actor, issue.companyId);
    return this.docsService.listRevisions(issue.id, key);
  }

  /** DELETE /issues/:id/documents/:key — delete a document (board-only) */
  @Delete('issues/:id/documents/:key')
  async deleteDocument(
    @Param('id') id: string,
    @Param('key') key: string,
    @CurrentActor() actor: Actor,
  ) {
    const issue = await this.issuesService.getById(id, actor);
    CompanyMemberGuard.assertCompanyAccess(actor, issue.companyId);

    // Board-only check (matches old server: req.actor.type !== 'board')
    if (actor.type !== 'board') {
      throw new ForbiddenException('Board authentication required');
    }

    const result = await this.docsService.deleteDocument(issue.id, key);
    if (!result) throw new NotFoundException('Document not found');

    const removed = result.removed as Record<string, unknown>;
    await this.docsService.logDocumentActivity(
      result.companyId,
      issue.id,
      'issue.document_deleted',
      { key: removed.key, documentId: removed.id, title: removed.title },
      actor,
    );

    return { ok: true };
  }
}
