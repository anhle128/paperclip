import { Global, Module } from '@nestjs/common';
import { loadConfig, type Config } from '@paperclipai/server/config';

/** Injection token for the typed application config. */
export const APP_CONFIG = Symbol('APP_CONFIG');

/** Re-export Config type for consumers. */
export type { Config } from '@paperclipai/server/config';

/**
 * Global config module providing typed config values via DI.
 *
 * Wraps loadConfig() from old server with server-v2 defaults:
 * - port defaults to 3200 (vs 3100 for old server)
 *
 * Config resolution order: config file → env vars → defaults.
 */
@Global()
@Module({
  providers: [
    {
      provide: APP_CONFIG,
      useFactory: (): Config => {
        const config = loadConfig();
        // Override port default for server-v2 (3200) unless explicitly set
        const explicitPort = process.env.PORT || config.port !== 3100;
        return {
          ...config,
          port: explicitPort ? config.port : 3200,
        };
      },
    },
  ],
  exports: [APP_CONFIG],
})
export class ConfigModule {}
