/**
 * Single source of truth for the app's brand / display name.
 *
 * To rename the whole site, set ONE of these — no code change needed:
 *
 *   • BRAND_NAME        (server env var, read by server.js and injected at
 *                        page-serve time) → changes instantly on next reload,
 *                        NO rebuild required. Best for production / Railway.
 *   • VITE_BRAND_NAME   (build-time env var, baked into the bundle) → applied
 *                        at build time. Useful for static-only hosting.
 *
 * If neither is set, it falls back to "Brex".
 *
 * Everything user-facing (logo wordmark, splash, page titles, copy) reads
 * BRAND_NAME from here, so one variable changes the name everywhere.
 */

interface AppConfig {
  brandName?: string;
}

declare global {
  interface Window {
    __APP_CONFIG__?: AppConfig;
  }
}

const runtimeName =
  typeof window !== "undefined" ? window.__APP_CONFIG__?.brandName : undefined;

const buildTimeName = import.meta.env.VITE_BRAND_NAME as string | undefined;

const DEFAULT_BRAND = "Brex";

export const BRAND_NAME: string =
  (runtimeName && runtimeName.trim()) ||
  (buildTimeName && buildTimeName.trim()) ||
  DEFAULT_BRAND;

/** Full browser-tab / SEO title built from the brand name. */
export const BRAND_TAGLINE = "Move money. Build your business.";
export const BRAND_TITLE = `${BRAND_NAME} — ${BRAND_TAGLINE}`;
