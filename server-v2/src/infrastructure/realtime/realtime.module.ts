import { Global, Module } from '@nestjs/common';

import { LIVE_EVENTS_SUBSCRIBE } from './realtime.tokens.js';
import { LiveEventsGateway } from './live-events.gateway.js';
import { LiveEventsService } from './live-events.service.js';

@Global()
@Module({
  providers: [
    {
      provide: LiveEventsService,
      useFactory: async () => {
        const mod = await import('@paperclipai/server/services/live-events');
        return new LiveEventsService(mod);
      },
    },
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
  exports: [LIVE_EVENTS_SUBSCRIBE, LiveEventsService],
})
export class RealtimeModule {}
