import {
  type CallHandler,
  type ExecutionContext,
  type NestInterceptor,
  Injectable,
  Logger,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { type Observable, tap } from 'rxjs';

/**
 * Global logging interceptor — logs HTTP requests with method, url, status, and duration.
 * Matches old server's pino-http log format (method url status — duration).
 */
@Injectable()
export class LoggingInterceptor implements NestInterceptor {
  private readonly logger = new Logger('HTTP');

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const ctx = context.switchToHttp();
    const req = ctx.getRequest<Request>();
    const res = ctx.getResponse<Response>();
    const start = Date.now();

    return next.handle().pipe(
      tap({
        next: () => {
          const duration = Date.now() - start;
          const status = res.statusCode;
          const msg = `${req.method} ${req.originalUrl} ${status} — ${duration}ms`;

          if (status >= 500) {
            this.logger.error(msg);
          } else if (status >= 400) {
            this.logger.warn(msg);
          } else {
            this.logger.log(msg);
          }
        },
        error: (err: unknown) => {
          const duration = Date.now() - start;
          const errMsg = err instanceof Error ? err.message : String(err);
          this.logger.error(
            `${req.method} ${req.originalUrl} ERR — ${duration}ms — ${errMsg}`,
          );
        },
      }),
    );
  }
}
