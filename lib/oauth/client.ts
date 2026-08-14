import { and, eq } from "drizzle-orm";
import { getDb } from "../../db";
import { oauthConnections } from "../../db/schema";
import { decryptSecret, encryptSecret } from "./crypto";
import { getProviderCredentials, redirectUri } from "./config";
import type { OAuthProvider } from "./types";

type TokenResponse = {
  access_token: string;
  refresh_token?: string;
  expires_in?: number;
  scope?: string;
};

async function tokenRequest(provider: OAuthProvider, body: Record<string, string>) {
  const endpoint = provider === "google" ? "https://oauth2.googleapis.com/token" : "https://auth.atlassian.com/oauth/token";
  const response = await fetch(endpoint, {
    method: "POST",
    headers: {
      "content-type": provider === "google" ? "application/x-www-form-urlencoded" : "application/json",
      accept: "application/json",
    },
    body: provider === "google" ? new URLSearchParams(body) : JSON.stringify(body),
    cache: "no-store",
  });
  if (!response.ok) throw new Error(`OAuth token request failed (${response.status})`);
  return await response.json() as TokenResponse;
}

export async function exchangeCode(provider: OAuthProvider, code: string, verifier: string, origin: string) {
  const { clientId, clientSecret } = getProviderCredentials(provider);
  return tokenRequest(provider, {
    grant_type: "authorization_code",
    client_id: clientId,
    client_secret: clientSecret,
    code,
    redirect_uri: redirectUri(provider, origin),
    code_verifier: verifier,
  });
}

async function refreshAccessToken(provider: OAuthProvider, refreshToken: string) {
  const { clientId, clientSecret } = getProviderCredentials(provider);
  return tokenRequest(provider, {
    grant_type: "refresh_token",
    client_id: clientId,
    client_secret: clientSecret,
    refresh_token: refreshToken,
  });
}

export async function getConnectionAccessToken(userId: string, provider: OAuthProvider) {
  const db = getDb();
  const [connection] = await db.select().from(oauthConnections).where(and(
    eq(oauthConnections.userId, userId),
    eq(oauthConnections.provider, provider),
  )).limit(1);
  if (!connection) throw new Error("Connection not found");

  const stillValid = !connection.tokenExpiresAt || connection.tokenExpiresAt.getTime() > Date.now() + 60_000;
  if (stillValid) return { connection, accessToken: decryptSecret(connection.encryptedAccessToken) };
  if (!connection.encryptedRefreshToken) throw new Error("Connection must be authorized again");

  const refreshed = await refreshAccessToken(provider, decryptSecret(connection.encryptedRefreshToken));
  const accessToken = refreshed.access_token;
  const [updated] = await db.update(oauthConnections).set({
    encryptedAccessToken: encryptSecret(accessToken),
    encryptedRefreshToken: refreshed.refresh_token
      ? encryptSecret(refreshed.refresh_token)
      : connection.encryptedRefreshToken,
    tokenExpiresAt: refreshed.expires_in ? new Date(Date.now() + refreshed.expires_in * 1000) : null,
    updatedAt: new Date(),
  }).where(and(eq(oauthConnections.id, connection.id), eq(oauthConnections.userId, userId))).returning();
  return { connection: updated, accessToken };
}
