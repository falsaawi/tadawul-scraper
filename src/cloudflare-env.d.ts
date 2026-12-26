import type { D1Database, Fetcher } from "@cloudflare/workers-types";

// Worker bindings + secrets available via getCloudflareContext().env.
// Hand-maintained (committed) so builds don't depend on `wrangler types`,
// whose newer output bundles workerd runtime types that redefine
// Response.json() as unknown and break the app's .json() calls.
declare global {
  interface CloudflareEnv {
    DB: D1Database;
    BROWSER: Fetcher;
    ASSETS: Fetcher;
    ADMIN_USERNAME?: string;
    ADMIN_PASSWORD?: string;
    AUTH_SECRET?: string;
    CRON_SECRET?: string;
    DATABASE_URL?: string;
    ANTHROPIC_API_KEY?: string;
    RESEND_API_KEY?: string;
    ALERT_EMAIL?: string;
    // Cloudflare Email Routing send binding (configured in wrangler.jsonc).
    SEND_EMAIL?: { send(message: unknown): Promise<void> };
  }
}

export {};
