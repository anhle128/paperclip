import {
  Controller,
  Delete,
  Get,
  Inject,
  Param,
  Post,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import multer from 'multer';
import { isAllowedContentType, MAX_ATTACHMENT_BYTES } from '@paperclipai/server/attachment-types';
import { createIssueAttachmentMetadataSchema } from '@paperclipai/shared';

import { CompanyMemberGuard } from '../../common/guards/company-member.guard.js';
import { CurrentActor } from '../../common/decorators/current-actor.decorator.js';
import type { Actor } from '../../common/types/actor.types.js';
import { IssuesAttachmentService } from './issues-attachment.service.js';

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_ATTACHMENT_BYTES, files: 1 },
});

/** Run multer single-file upload as a promise. */
function runSingleFileUpload(req: Request, res: Response): Promise<void> {
  return new Promise((resolve, reject) => {
    upload.single('file')(req, res, (err: unknown) => {
      if (err) reject(err);
      else resolve();
    });
  });
}

@Controller()
export class IssuesAttachmentController {
  constructor(@Inject(IssuesAttachmentService) private readonly attachmentService: IssuesAttachmentService) {}

  @Get('issues/:id/attachments')
  list(
    @Param('id') id: string,
    @CurrentActor() actor: Actor,
  ) {
    return this.attachmentService.list(id, actor);
  }

  @Post('companies/:companyId/issues/:issueId/attachments')
  @UseGuards(CompanyMemberGuard)
  async upload(
    @Param('companyId') companyId: string,
    @Param('issueId') issueId: string,
    @CurrentActor() actor: Actor,
    @Req() req: Request,
    @Res() res: Response,
  ) {
    try {
      await runSingleFileUpload(req, res);
    } catch (err) {
      if (err instanceof multer.MulterError) {
        if (err.code === 'LIMIT_FILE_SIZE') {
          res.status(422).json({ error: `Attachment exceeds ${MAX_ATTACHMENT_BYTES} bytes` });
          return;
        }
        res.status(400).json({ error: err.message });
        return;
      }
      throw err;
    }

    const file = (req as Request & { file?: { mimetype: string; buffer: Buffer; originalname: string } }).file;
    if (!file) {
      res.status(400).json({ error: "Missing file field 'file'" });
      return;
    }
    const contentType = (file.mimetype || '').toLowerCase();
    if (!isAllowedContentType(contentType)) {
      res.status(422).json({ error: `Unsupported attachment type: ${contentType || 'unknown'}` });
      return;
    }
    if (file.buffer.length <= 0) {
      res.status(422).json({ error: 'Attachment is empty' });
      return;
    }

    const parsedMeta = createIssueAttachmentMetadataSchema.safeParse(req.body ?? {});
    if (!parsedMeta.success) {
      res.status(400).json({ error: 'Invalid attachment metadata', details: parsedMeta.error.issues });
      return;
    }

    const attachment = await this.attachmentService.upload({
      companyId,
      issueId,
      issueCommentId: parsedMeta.data.issueCommentId ?? null,
      file: { mimetype: contentType, buffer: file.buffer, originalname: file.originalname },
      actor,
    });

    res.status(201).json(attachment);
  }

  @Get('attachments/:attachmentId/content')
  async getContent(
    @Param('attachmentId') attachmentId: string,
    @CurrentActor() actor: Actor,
    @Res() res: Response,
  ) {
    const result = await this.attachmentService.getContent(attachmentId);
    CompanyMemberGuard.assertCompanyAccess(actor, result.attachment.companyId);

    res.setHeader('Content-Type', result.contentType);
    res.setHeader('Content-Length', String(result.contentLength));
    res.setHeader('Cache-Control', 'private, max-age=60');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    if (result.contentType === 'image/svg+xml') {
      res.setHeader(
        'Content-Security-Policy',
        "sandbox; default-src 'none'; img-src 'self' data:; style-src 'unsafe-inline'",
      );
    }
    const filename = result.attachment.originalFilename ?? 'attachment';
    res.setHeader('Content-Disposition', `inline; filename="${filename.replaceAll('"', '')}"`);

    result.stream.on('error', () => {
      if (!res.headersSent) {
        res.status(500).json({ error: 'Stream error' });
      }
    });
    result.stream.pipe(res);
  }

  @Delete('attachments/:attachmentId')
  async remove(
    @Param('attachmentId') attachmentId: string,
    @CurrentActor() actor: Actor,
  ) {
    const attachment = await this.attachmentService.getContent(attachmentId);
    CompanyMemberGuard.assertCompanyAccess(actor, attachment.attachment.companyId);
    await this.attachmentService.remove(attachmentId);
    return { ok: true };
  }
}
