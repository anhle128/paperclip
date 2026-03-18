import { BadRequestException } from '@nestjs/common';
import type { CostDateRange } from '../../core/ports/index.js';

/** Parse optional from/to date query params into a CostDateRange. */
export function parseDateRange(query: Record<string, unknown>): CostDateRange | undefined {
  const fromRaw = query.from as string | undefined;
  const toRaw = query.to as string | undefined;
  const from = fromRaw ? new Date(fromRaw) : undefined;
  const to = toRaw ? new Date(toRaw) : undefined;
  if (from && isNaN(from.getTime())) throw new BadRequestException("invalid 'from' date");
  if (to && isNaN(to.getTime())) throw new BadRequestException("invalid 'to' date");
  return (from || to) ? { from, to } : undefined;
}

/** Parse optional limit query param, defaulting to 100. Valid range: 1-500. */
export function parseLimit(query: Record<string, unknown>): number {
  const raw = query.limit as string | undefined;
  if (!raw) return 100;
  const limit = Number.parseInt(raw, 10);
  if (!Number.isFinite(limit) || limit <= 0 || limit > 500) {
    throw new BadRequestException("invalid 'limit' value");
  }
  return limit;
}
