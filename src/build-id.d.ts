/** Set by Vite at build time (see vite.config.ts). */
declare const __BUILD_ID__: string;

interface ImportMetaEnv {
  /** Stats relay page URL; empty or unset builds stats out. See src/integrations/analyticsEvents.ts. */
  readonly VITE_ANALYTICS_RELAY?: string;
}
