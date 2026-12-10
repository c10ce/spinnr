/** Set by Vite at build time (see vite.config.ts). */
declare const __BUILD_ID__: string;
/** True in the browser demo build (npm run build:web), which has no overlay server, Streamer.bot or stats. */
declare const __WEB_DEMO__: boolean;

interface ImportMetaEnv {
  /** Stats relay page URL; empty or unset builds stats out. See src/integrations/analyticsEvents.ts. */
  readonly VITE_ANALYTICS_RELAY?: string;
}
