import { Global, Module } from '@nestjs/common';

import { LIVE_EVENTS_SUBSCRIBE } from './realtime.tokens.js';
import { LiveEventsGateway } from './live-events.gateway.js';

@Global()
@Module({
  providers: [
    {
      provide: LIVE_EVENTS_SUBSCRIBE,
      useFactory: async () => {
        const { subscribeCompanyLiveEvents } = await import(
          '@paperclipai/server/services/live-events'
        );
        return subscribeCompanyLiveEvents;
      },
    },
    LiveEventsGateway,
  ],
  exports: [LIVE_EVENTS_SUBSCRIBE],
})
export class RealtimeModule {}
