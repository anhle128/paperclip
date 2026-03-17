import {
  type ExceptionFilter,
  Catch,
  type ArgumentsHost,
  HttpException,
  Logger,
} from '@nestjs/common';
import type { Response } from 'express';
import { ZodError } from 'zod';

/**
 * Global exception filter matching old server's error response format:
 * - HttpException → { error: message, details?: ... }
 * - ZodError → 400 { error: "Validation error", details: [...] }
 * - Unknown → 500 { error: "Internal server error" }
 */
@Catch()
export class HttpExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(HttpExceptionFilter.name);

  catch(exception: unknown, host: ArgumentsHost) {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();

    if (exception instanceof HttpException) {
      const status = exception.getStatus();
      const body = exception.getResponse();

      if (status >= 500) {
        this.logger.error(exception.message, exception.stack);
      }

      // NestJS HttpException response can be string or object
      if (typeof body === 'string') {
        response.status(status).json({ error: body });
      } else if (typeof body === 'object' && body !== null) {
        // Pass through structured responses (e.g. from ZodValidationPipe)
        const obj = body as Record<string, unknown>;
        response.status(status).json({
          error: obj['error'] ?? obj['message'] ?? exception.message,
          ...(obj['details'] ? { details: obj['details'] } : {}),
        });
      } else {
        response.status(status).json({ error: exception.message });
      }
      return;
    }

    if (exception instanceof ZodError) {
      response.status(400).json({
        error: 'Validation error',
        details: exception.errors,
      });
      return;
    }

    // Unhandled exception → 500
    const message =
      exception instanceof Error ? exception.message : String(exception);
    const stack =
      exception instanceof Error ? exception.stack : undefined;
    this.logger.error(message, stack);

    response.status(500).json({ error: 'Internal server error' });
  }
}
