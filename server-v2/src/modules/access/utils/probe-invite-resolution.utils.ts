/** Probe a URL with HEAD to check if a webhook endpoint is reachable. */

type InviteResolutionProbe = {
  status: 'reachable' | 'timeout' | 'unreachable';
  method: 'HEAD';
  durationMs: number;
  httpStatus: number | null;
  message: string;
};

function isAbortError(error: unknown): boolean {
  return error instanceof Error && error.name === 'AbortError';
}

export async function probeInviteResolutionTarget(
  url: URL,
  timeoutMs: number,
): Promise<InviteResolutionProbe> {
  const startedAt = Date.now();
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(url, {
      method: 'HEAD',
      redirect: 'manual',
      signal: controller.signal,
    });
    const durationMs = Date.now() - startedAt;
    if (
      response.ok ||
      response.status === 401 ||
      response.status === 403 ||
      response.status === 404 ||
      response.status === 405 ||
      response.status === 422 ||
      response.status === 500 ||
      response.status === 501
    ) {
      return {
        status: 'reachable',
        method: 'HEAD',
        durationMs,
        httpStatus: response.status,
        message: `Webhook endpoint responded to HEAD with HTTP ${response.status}.`,
      };
    }
    return {
      status: 'unreachable',
      method: 'HEAD',
      durationMs,
      httpStatus: response.status,
      message: `Webhook endpoint probe returned HTTP ${response.status}.`,
    };
  } catch (error) {
    const durationMs = Date.now() - startedAt;
    if (isAbortError(error)) {
      return {
        status: 'timeout',
        method: 'HEAD',
        durationMs,
        httpStatus: null,
        message: `Webhook endpoint probe timed out after ${timeoutMs}ms.`,
      };
    }
    return {
      status: 'unreachable',
      method: 'HEAD',
      durationMs,
      httpStatus: null,
      message: error instanceof Error ? error.message : 'Webhook endpoint probe failed.',
    };
  } finally {
    clearTimeout(timeout);
  }
}
