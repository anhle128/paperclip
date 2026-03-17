import type { Request } from 'express';

/** Extract base URL from Express request, respecting proxy headers. */
export function requestBaseUrl(req: Request): string {
  const forwardedProto = req.header('x-forwarded-proto');
  const proto = forwardedProto?.split(',')[0]?.trim() || req.protocol || 'http';
  const host = req.header('x-forwarded-host')?.split(',')[0]?.trim() || req.header('host');
  if (!host) return '';
  return `${proto}://${host}`;
}

/** Extract client IP from Express request, respecting proxy headers. */
export function requestIp(req: Request): string {
  const forwarded = req.header('x-forwarded-for');
  if (forwarded) {
    const first = forwarded.split(',')[0]?.trim();
    if (first) return first;
  }
  return req.ip || 'unknown';
}

/** Strip claimSecretHash from join request response (never reveal hash). */
export function toJoinRequestResponse<T extends { claimSecretHash?: unknown }>(
  row: T,
): Omit<T, 'claimSecretHash'> {
  const { claimSecretHash: _claimSecretHash, ...safe } = row;
  return safe;
}
