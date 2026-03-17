import { type PipeTransform, BadRequestException } from '@nestjs/common';
import type { ZodSchema } from 'zod';
import { ZodError } from 'zod';

/**
 * NestJS pipe that validates input against a Zod schema.
 * Usage: @UsePipes(new ZodValidationPipe(mySchema)) or as param decorator pipe.
 */
export class ZodValidationPipe implements PipeTransform {
  constructor(private readonly schema: ZodSchema) {}

  transform(value: unknown) {
    try {
      return this.schema.parse(value);
    } catch (err) {
      if (err instanceof ZodError) {
        throw new BadRequestException({
          error: 'Validation error',
          details: err.errors,
        });
      }
      throw err;
    }
  }
}
