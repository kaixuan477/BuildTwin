// One-off diagnostic (not part of the app) — constructs the real Google
// authorization URL using the actual OAuth config code and the values in
// .env.local, without needing a logged-in session or Supabase at all.
// Run with: node --env-file=.env.local scripts/test-google-oauth-url.mjs
import { authorizationUrl, newOAuthState, redirectUri } from "../lib/oauth/config.ts";

const state = newOAuthState("google", "diagnostic-user", "/");
const callback = redirectUri("google", "http://localhost:3000");
const url = authorizationUrl("google", callback, state);

console.log("Callback registered with Google must exactly match:", callback);
console.log("");
console.log("Open this URL in your browser (should show the Google consent screen):");
console.log(url.toString());
