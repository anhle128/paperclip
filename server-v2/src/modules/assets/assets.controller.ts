import {
  Controller,
  Get,
  Param,
  Post,
  Req,
  Res,
  ForbiddenException,
  BadRequestException,
  UnprocessableEntityException,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import multer from 'multer';
import createDOMPurify from 'dompurify';
import { JSDOM } from 'jsdom';
import { createAssetImageMetadataSchema } from '@paperclipai/shared';
import { isAllowedContentType, MAX_ATTACHMENT_BYTES } from '@paperclipai/server/attachment-types';

import { CurrentActor } from '../../common/decorators/current-actor.decorator.js';
import type { Actor } from '../../common/types/actor.types.js';
import { AssetsService } from './assets.service.js';

const SVG_CONTENT_TYPE = 'image/svg+xml';
const ALLOWED_COMPANY_LOGO_CONTENT_TYPES = new Set([
  'image/png',
  'image/jpeg',
  'image/jpg',
  'image/webp',
  'image/gif',
  SVG_CONTENT_TYPE,
]);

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

/** Sanitize SVG buffer using DOMPurify — removes event handlers, external hrefs. */
function sanitizeSvgBuffer(input: Buffer): Buffer | null {
  const raw = input.toString('utf8').trim();
  if (!raw) return null;

  const baseDom = new JSDOM('');
  const domPurify = createDOMPurify(
    baseDom.window as unknown as Parameters<typeof createDOMPurify>[0],
  );
  domPurify.addHook('uponSanitizeAttribute', (_node, data) => {
    const attrName = data.attrName.toLowerCase();
    const attrValue = (data.attrValue ?? '').trim();
    if (attrName.startsWith('on')) {
      data.keepAttr = false;
      return;
    }
    if ((attrName === 'href' || attrName === 'xlink:href') && attrValue && !attrValue.startsWith('#')) {
      data.keepAttr = false;
    }
  });

  let parsedDom: JSDOM | null = null;
  try {
    const sanitized = domPurify.sanitize(raw, {
      USE_PROFILES: { svg: true, svgFilters: true, html: false },
      FORBID_TAGS: ['script', 'foreignObject'],
      FORBID_CONTENTS: ['script', 'foreignObject'],
      RETURN_TRUSTED_TYPE: false,
    });

    parsedDom = new JSDOM(sanitized, { contentType: SVG_CONTENT_TYPE });
    const document = parsedDom.window.document;
    const root = document.documentElement;
    if (!root || root.tagName.toLowerCase() !== 'svg') return null;

    for (const el of Array.from(root.querySelectorAll('script, foreignObject'))) {
      el.remove();
    }
    for (const el of Array.from(root.querySelectorAll('*'))) {
      for (const attr of Array.from(el.attributes)) {
        const name = attr.name.toLowerCase();
        const value = attr.value.trim();
        if (name.startsWith('on')) {
          el.removeAttribute(attr.name);
          continue;
        }
        if ((name === 'href' || name === 'xlink:href') && value && !value.startsWith('#')) {
          el.removeAttribute(attr.name);
        }
      }
    }

    const output = root.outerHTML.trim();
    if (!output || !/^<svg[\s>]/i.test(output)) return null;
    return Buffer.from(output, 'utf8');
  } catch {
    return null;
  } finally {
    parsedDom?.window.close();
    baseDom.window.close();
  }
}

/** Extract actor info for activity logging. */
function getActorInfo(actor: Actor) {
  return {
    actorType: actor.type === 'agent' ? 'agent' : 'board',
    actorId: actor.userId ?? actor.agentId ?? 'unknown',
    agentId: actor.agentId ?? null,
    runId: actor.runId ?? null,
  };
}

@Controller()
export class AssetsController {
  constructor(private readonly assetsService: AssetsService) {}

  private assertCompanyAccess(actor: Actor, companyId: string) {
    if (actor.source === 'local_implicit' || actor.isInstanceAdmin) return;
    if (!actor.companyIds?.includes(companyId)) {
      throw new ForbiddenException('No access to this company');
    }
  }

  @Post('companies/:companyId/assets/images')
  async uploadImage(
    @Param('companyId') companyId: string,
    @CurrentActor() actor: Actor,
    @Req() req: Request,
    @Res() res: Response,
  ) {
    this.assertCompanyAccess(actor, companyId);

    try {
      await runSingleFileUpload(req, res);
    } catch (err) {
      if (err instanceof multer.MulterError) {
        if (err.code === 'LIMIT_FILE_SIZE') {
          res.status(422).json({ error: `File exceeds ${MAX_ATTACHMENT_BYTES} bytes` });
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

    const parsedMeta = createAssetImageMetadataSchema.safeParse(req.body ?? {});
    if (!parsedMeta.success) {
      res.status(400).json({ error: 'Invalid image metadata', details: parsedMeta.error.issues });
      return;
    }

    const namespaceSuffix = parsedMeta.data.namespace ?? 'general';
    const contentType = (file.mimetype || '').toLowerCase();
    if (contentType !== SVG_CONTENT_TYPE && !isAllowedContentType(contentType)) {
      res.status(422).json({ error: `Unsupported file type: ${contentType || 'unknown'}` });
      return;
    }

    let fileBody = file.buffer;
    if (contentType === SVG_CONTENT_TYPE) {
      const sanitized = sanitizeSvgBuffer(file.buffer);
      if (!sanitized || sanitized.length <= 0) {
        res.status(422).json({ error: 'SVG could not be sanitized' });
        return;
      }
      fileBody = sanitized;
    }
    if (fileBody.length <= 0) {
      res.status(422).json({ error: 'Image is empty' });
      return;
    }

    const actorInfo = getActorInfo(actor);
    const asset = await this.assetsService.upload({
      companyId,
      namespace: `assets/${namespaceSuffix}`,
      originalFilename: file.originalname || null,
      contentType,
      body: fileBody,
      createdByAgentId: actorInfo.agentId,
      createdByUserId: actor.type !== 'agent' ? actor.userId ?? null : null,
    });

    res.status(201).json({
      assetId: asset.id,
      companyId: asset.companyId,
      provider: asset.provider,
      objectKey: asset.objectKey,
      contentType: asset.contentType,
      byteSize: asset.byteSize,
      sha256: asset.sha256,
      originalFilename: asset.originalFilename,
      createdByAgentId: asset.createdByAgentId,
      createdByUserId: asset.createdByUserId,
      createdAt: asset.createdAt,
      updatedAt: asset.updatedAt,
      contentPath: `/api/assets/${asset.id}/content`,
    });
  }

  @Post('companies/:companyId/logo')
  async uploadLogo(
    @Param('companyId') companyId: string,
    @CurrentActor() actor: Actor,
    @Req() req: Request,
    @Res() res: Response,
  ) {
    this.assertCompanyAccess(actor, companyId);

    try {
      await runSingleFileUpload(req, res);
    } catch (err) {
      if (err instanceof multer.MulterError) {
        if (err.code === 'LIMIT_FILE_SIZE') {
          res.status(422).json({ error: `Image exceeds ${MAX_ATTACHMENT_BYTES} bytes` });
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
    if (!ALLOWED_COMPANY_LOGO_CONTENT_TYPES.has(contentType)) {
      res.status(422).json({ error: `Unsupported image type: ${contentType || 'unknown'}` });
      return;
    }

    let fileBody = file.buffer;
    if (contentType === SVG_CONTENT_TYPE) {
      const sanitized = sanitizeSvgBuffer(file.buffer);
      if (!sanitized || sanitized.length <= 0) {
        res.status(422).json({ error: 'SVG could not be sanitized' });
        return;
      }
      fileBody = sanitized;
    }
    if (fileBody.length <= 0) {
      res.status(422).json({ error: 'Image is empty' });
      return;
    }

    const actorInfo = getActorInfo(actor);
    const asset = await this.assetsService.upload({
      companyId,
      namespace: 'assets/companies',
      originalFilename: file.originalname || null,
      contentType,
      body: fileBody,
      createdByAgentId: actorInfo.agentId,
      createdByUserId: actor.type !== 'agent' ? actor.userId ?? null : null,
    });

    res.status(201).json({
      assetId: asset.id,
      companyId: asset.companyId,
      provider: asset.provider,
      objectKey: asset.objectKey,
      contentType: asset.contentType,
      byteSize: asset.byteSize,
      sha256: asset.sha256,
      originalFilename: asset.originalFilename,
      createdByAgentId: asset.createdByAgentId,
      createdByUserId: asset.createdByUserId,
      createdAt: asset.createdAt,
      updatedAt: asset.updatedAt,
      contentPath: `/api/assets/${asset.id}/content`,
    });
  }

  @Get('assets/:assetId/content')
  async getContent(
    @Param('assetId') assetId: string,
    @CurrentActor() actor: Actor,
    @Res() res: Response,
  ) {
    const result = await this.assetsService.getContent(assetId);
    this.assertCompanyAccess(actor, result.asset.companyId);

    res.setHeader('Content-Type', result.contentType);
    res.setHeader('Content-Length', String(result.contentLength));
    res.setHeader('Cache-Control', 'private, max-age=60');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    if (result.contentType === SVG_CONTENT_TYPE) {
      res.setHeader('Content-Security-Policy', "sandbox; default-src 'none'; img-src 'self' data:; style-src 'unsafe-inline'");
    }
    const filename = result.asset.originalFilename ?? 'asset';
    res.setHeader('Content-Disposition', `inline; filename="${filename.replaceAll('"', '')}"`);

    result.stream.on('error', (err) => {
      if (!res.headersSent) {
        res.status(500).json({ error: 'Stream error' });
      }
    });
    result.stream.pipe(res);
  }
}
