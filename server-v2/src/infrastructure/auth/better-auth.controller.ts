import {
  All,
  Controller,
  Inject,
  Req,
  Res,
} from '@nestjs/common';
import type { Request, Response } from 'express';

import { Public } from '../../common/decorators/public.decorator.js';
import { APP_CONFIG, type Config } from '../../config/index.js';
import { BETTER_AUTH_INSTANCE } from './auth.tokens.js';

/**
 * Proxies all /api/auth/* requests to Better Auth's Node handler.
 * Only active in authenticated deployment mode; in local_trusted mode
 * the auth instance is null and all requests return 404.
 */
@Controller('auth')
export class BetterAuthController {
  private handler: ((req: Request, res: Response) => void) | null = null;

  constructor(
    @Inject(BETTER_AUTH_INSTANCE) private readonly auth: unknown,
    @Inject(APP_CONFIG) private readonly config: Config,
  ) {
    if (this.auth && this.config.deploymentMode === 'authenticated') {
      // Lazy-init the handler to avoid importing better-auth at module load in local_trusted mode
      void import('@paperclipai/server/auth/better-auth').then((mod) => {
        this.handler = mod.createBetterAuthHandler(
          this.auth as Parameters<typeof mod.createBetterAuthHandler>[0],
        ) as unknown as (req: Request, res: Response) => void;
      });
    }
  }

  @Public()
  @All('*path')
  handleAuth(@Req() req: Request, @Res() res: Response): void {
    if (!this.handler) {
      res.status(404).json({ error: 'Auth not available in this deployment mode' });
      return;
    }
    // Better Auth handler processes the request/response directly
    this.handler(req, res);
  }
}
