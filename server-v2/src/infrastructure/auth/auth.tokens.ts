/** DI token for the Better Auth instance (nullable — only set in authenticated mode). */
export const BETTER_AUTH_INSTANCE = Symbol('BETTER_AUTH_INSTANCE');

/** DI token for the session resolver function. */
export const SESSION_RESOLVER = Symbol('SESSION_RESOLVER');

/** DI token for the session-from-headers resolver function. */
export const SESSION_FROM_HEADERS_RESOLVER = Symbol('SESSION_FROM_HEADERS_RESOLVER');

/** DI token for the auth-ready flag. */
export const AUTH_READY = Symbol('AUTH_READY');
