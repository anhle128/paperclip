/**
 * Actor types for request authentication/authorization.
 * Mirrors the Express actor type from the old server.
 */

export type ActorType = 'board' | 'agent' | 'none';

export type ActorSource = 'local_implicit' | 'session' | 'agent_key' | 'agent_jwt' | 'none';

export interface Actor {
  type: ActorType;
  userId?: string;
  agentId?: string;
  companyId?: string;
  companyIds?: string[];
  isInstanceAdmin?: boolean;
  keyId?: string;
  runId?: string;
  source?: ActorSource;
}

/** Key used to attach actor to the NestJS request object. */
export const REQUEST_ACTOR_KEY = 'actor';
