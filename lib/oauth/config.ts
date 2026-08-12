import { createHash, randomBytes } from "node:crypto";
import type { OAuthProvider } from "./types";

export type OAuthState = {
  provider: OAuthProvider;
  state: string;
  verifier: string;
  userId: string;
  returnTo: string;
  expiresAt: number;
};

export function oauthCookieName(provider: OAuthProvider) {
  return `buildtwin_oauth_${provider}`;
}

export function newOAuthState(provider: OAuthProvider, userId: string, returnTo: string): OAuthState {
  return {
    provider,
    userId,
    returnTo,
    state: randomBytes(24).toString("base64url"),
    verifier: randomBytes(48).toString("base64url"),
    expiresAt: Date.now() + 10 * 60 * 1000,
  };
}

export function pkceChallenge(verifier: string) {
  return createHash("sha256").update(verifier).digest("base64url");
}

export function redirectUri(provider: OAuthProvider, origin: string) {
  const configured = provider === "google"
    ? process.env.GOOGLE_OAUTH_REDIRECT_URI
    : process.env.ATLASSIAN_OAUTH_REDIRECT_URI;
  return configured || new URL(`/api/oauth/${provider}/callback`, origin).toString();
}

export function getProviderCredentials(provider: OAuthProvider) {
  const clientId = provider === "google" ? process.env.GOOGLE_OAUTH_CLIENT_ID : process.env.ATLASSIAN_OAUTH_CLIENT_ID;
  const clientSecret = provider === "google" ? process.env.GOOGLE_OAUTH_CLIENT_SECRET : process.env.ATLASSIAN_OAUTH_CLIENT_SECRET;
  if (!clientId || !clientSecret) throw new Error(`${provider} OAuth is not configured`);
  return { clientId, clientSecret };
}

export function authorizationUrl(provider: OAuthProvider, callback: string, state: OAuthState) {
  const { clientId } = getProviderCredentials(provider);
  const url = new URL(provider === "google"
    ? "https://accounts.google.com/o/oauth2/v2/auth"
    : "https://auth.atlassian.com/authorize");
  url.searchParams.set("client_id", clientId);
  url.searchParams.set("redirect_uri", callback);
  url.searchParams.set("response_type", "code");
  url.searchParams.set("state", state.state);
  url.searchParams.set("code_challenge", pkceChallenge(state.verifier));
  url.searchParams.set("code_challenge_method", "S256");
  if (provider === "google") {
    url.searchParams.set("scope", "openid email https://www.googleapis.com/auth/drive.readonly https://www.googleapis.com/auth/documents.readonly");
    url.searchParams.set("access_type", "offline");
    url.searchParams.set("include_granted_scopes", "true");
    url.searchParams.set("prompt", "consent");
  } else {
    url.searchParams.set("scope", "read:me read:jira-user read:jira-work read:confluence-content.all read:confluence-space.summary offline_access");
    url.searchParams.set("audience", "api.atlassian.com");
    url.searchParams.set("prompt", "consent");
  }
  return url;
}
