import { BadRequestException } from '@nestjs/common';
import { describe, expect, it } from 'vitest';

import { parseDateRange, parseLimit } from '../modules/costs/costs.utils.js';

describe('parseDateRange', () => {
  it('accepts valid ISO date strings', () => {
    const range = parseDateRange({
      from: '2026-01-01T00:00:00.000Z',
      to: '2026-01-31T23:59:59.999Z',
    });
    expect(range).toEqual({
      from: new Date('2026-01-01T00:00:00.000Z'),
      to: new Date('2026-01-31T23:59:59.999Z'),
    });
  });

  it("throws BadRequestException for an invalid 'from' date string", () => {
    expect(() => parseDateRange({ from: 'not-a-date' })).toThrow(BadRequestException);
    expect(() => parseDateRange({ from: 'not-a-date' })).toThrow(/invalid 'from' date/i);
  });

  it("throws BadRequestException for an invalid 'to' date string", () => {
    expect(() => parseDateRange({ to: 'banana' })).toThrow(BadRequestException);
    expect(() => parseDateRange({ to: 'banana' })).toThrow(/invalid 'to' date/i);
  });

  it('returns undefined when no dates provided', () => {
    expect(parseDateRange({})).toBeUndefined();
  });
});

describe('parseLimit', () => {
  it('returns 100 as default when no limit provided', () => {
    expect(parseLimit({})).toBe(100);
  });

  it('accepts valid limit values', () => {
    expect(parseLimit({ limit: '25' })).toBe(25);
  });

  it("throws BadRequestException for invalid limit '0'", () => {
    expect(() => parseLimit({ limit: '0' })).toThrow(BadRequestException);
    expect(() => parseLimit({ limit: '0' })).toThrow(/invalid 'limit'/i);
  });

  it('throws BadRequestException for limit exceeding 500', () => {
    expect(() => parseLimit({ limit: '501' })).toThrow(BadRequestException);
  });

  it('throws BadRequestException for non-numeric limit', () => {
    expect(() => parseLimit({ limit: 'abc' })).toThrow(BadRequestException);
  });
});
