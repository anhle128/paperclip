import { Injectable } from '@nestjs/common';
import type { LiveEvent, LiveEventType } from '@paperclipai/shared';

type LiveEventPayload = Record<string, unknown>;
type LiveEventListener = (event: LiveEvent) => void;

/** Shape of the old server's live-events module. */
interface LiveEventsFns {
  publishLiveEvent: (input: {
    companyId: string;
    type: LiveEventType;
    payload?: LiveEventPayload;
  }) => LiveEvent;
  publishGlobalLiveEvent: (input: {
    type: LiveEventType;
    payload?: LiveEventPayload;
  }) => LiveEvent;
  subscribeCompanyLiveEvents: (companyId: string, listener: LiveEventListener) => () => void;
  subscribeGlobalLiveEvents: (listener: LiveEventListener) => () => void;
}

/**
 * Injectable NestJS service wrapping the shared EventEmitter from
 * `@paperclipai/server/services/live-events`. Provides publish/subscribe
 * for both company-scoped and global ("*" channel) live events.
 */
@Injectable()
export class LiveEventsService {
  constructor(private readonly fns: LiveEventsFns) {}

  /** Publish a company-scoped event. */
  publish(input: {
    companyId: string;
    type: LiveEventType;
    payload?: LiveEventPayload;
  }): LiveEvent {
    return this.fns.publishLiveEvent(input);
  }

  /** Publish a global (instance-wide) event on the "*" channel. */
  publishGlobal(input: { type: LiveEventType; payload?: LiveEventPayload }): LiveEvent {
    return this.fns.publishGlobalLiveEvent(input);
  }

  /** Subscribe to company-scoped events. Returns an unsubscribe function. */
  subscribeCompany(companyId: string, listener: LiveEventListener): () => void {
    return this.fns.subscribeCompanyLiveEvents(companyId, listener);
  }

  /** Subscribe to global ("*" channel) events. Returns an unsubscribe function. */
  subscribeGlobal(listener: LiveEventListener): () => void {
    return this.fns.subscribeGlobalLiveEvents(listener);
  }
}
