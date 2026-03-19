import {
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';

import {
  ISSUE_REPO,
  type IIssueRepository,
  type IssueAttachment,
} from '../../core/ports/index.js';
import { STORAGE_SERVICE, type StorageService } from '../../infrastructure/storage/index.js';
import type { Actor } from '../../common/types/actor.types.js';

/** Add contentPath to attachment for API response. */
function withContentPath(a: IssueAttachment) {
  return { ...a, contentPath: `/api/attachments/${a.id}/content` };
}

@Injectable()
export class IssuesAttachmentService {
  private readonly logger = new Logger(IssuesAttachmentService.name);

  constructor(
    @Inject(ISSUE_REPO) private readonly issueRepo: IIssueRepository,
    @Inject(STORAGE_SERVICE) private readonly storage: StorageService,
  ) {}

  async list(issueId: string, actor: Actor) {
    const resolvedId = await this.resolveId(issueId);
    const issue = await this.issueRepo.findById(resolvedId);
    if (!issue) throw new NotFoundException('Issue not found');
    const attachments = await this.issueRepo.listAttachments(resolvedId);
    return attachments.map(withContentPath);
  }

  async upload(input: {
    companyId: string;
    issueId: string;
    issueCommentId?: string | null;
    file: { mimetype: string; buffer: Buffer; originalname: string };
    actor: Actor;
  }) {
    const { companyId, issueId, file, actor } = input;

    const issue = await this.issueRepo.findById(issueId);
    if (!issue) throw new NotFoundException('Issue not found');
    if (issue.companyId !== companyId) {
      throw new UnprocessableEntityException('Issue does not belong to company');
    }

    const stored = await this.storage.putFile({
      companyId,
      namespace: `issues/${issueId}`,
      originalFilename: file.originalname || null,
      contentType: file.mimetype,
      body: file.buffer,
    });

    const attachment = await this.issueRepo.createAttachment({
      issueId,
      issueCommentId: input.issueCommentId ?? null,
      provider: stored.provider,
      objectKey: stored.objectKey,
      contentType: stored.contentType,
      byteSize: stored.byteSize,
      sha256: stored.sha256,
      originalFilename: stored.originalFilename,
      createdByAgentId: actor.type === 'agent' ? (actor.agentId ?? null) : null,
      createdByUserId: actor.type !== 'agent' ? (actor.userId ?? null) : null,
    });

    return withContentPath(attachment);
  }

  async getContent(attachmentId: string) {
    const attachment = await this.issueRepo.getAttachmentById(attachmentId);
    if (!attachment) throw new NotFoundException('Attachment not found');

    const object = await this.storage.getObject(attachment.companyId, attachment.objectKey);
    return {
      attachment,
      stream: object.stream,
      contentType: attachment.contentType || object.contentType || 'application/octet-stream',
      contentLength: attachment.byteSize || object.contentLength || 0,
    };
  }

  /** Resolve human-readable identifier (e.g. TES-1) to UUID. */
  private async resolveId(idOrIdentifier: string): Promise<string> {
    if (/^[A-Z]+-\d+$/i.test(idOrIdentifier)) {
      if (this.issueRepo.findByIdentifier) {
        const issue = await this.issueRepo.findByIdentifier(idOrIdentifier);
        if (issue) return issue.id;
      }
    }
    return idOrIdentifier;
  }

  async remove(attachmentId: string) {
    const attachment = await this.issueRepo.getAttachmentById(attachmentId);
    if (!attachment) throw new NotFoundException('Attachment not found');

    try {
      await this.storage.deleteObject(attachment.companyId, attachment.objectKey);
    } catch (err) {
      this.logger.warn(
        { err, attachmentId },
        'storage delete failed while removing attachment',
      );
    }

    const removed = await this.issueRepo.removeAttachment(attachmentId);
    if (!removed) throw new NotFoundException('Attachment not found');
    return removed;
  }
}
