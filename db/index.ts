import { drizzle } from "drizzle-orm/d1";
import * as schema from "./schema";

export async function getDb() {
  // Imported dynamically (not as a static top-level import) so plain Node.js
  // — e.g. the rendered-html smoke test, which imports the built server bundle
  // directly outside the Workers runtime — doesn't fail on the `cloudflare:`
  // URL scheme for code paths that are never actually invoked during that test.
  const { env } = await import("cloudflare:workers");

  if (!env.DB) {
    throw new Error(
      "Cloudflare D1 binding `DB` is unavailable. Set the `d1` field in .openai/hosting.json to `DB` or let your control plane inject the real binding values before using the database."
    );
  }

  return drizzle(env.DB, { schema });
}
