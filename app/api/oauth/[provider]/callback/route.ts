import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { getDb } from "../../../../../db";
import { oauthConnections } from "../../../../../db/schema";
import { requireApiUser } from "../../../../../lib/auth";
import { exchangeCode } from "../../../../../lib/oauth/client";
import { oauthCookieName } from "../../../../../lib/oauth/config";
import { decryptSecret, encryptSecret } from "../../../../../lib/oauth/crypto";
import { parseOAuthProvider } from "../../../../../lib/oauth/types";

type StoredState = { provider: string; state: string; verifier: string; userId: string; returnTo: string; expiresAt: number };

async function accountDetails(provider: "google" | "atlassian", accessToken: string) {
  const endpoint = provider === "google" ? "https://openidconnect.googleapis.com/v1/userinfo" : "https://api.atlassian.com/me";
  const response = await fetch(endpoint, { headers: { authorization: `Bearer ${accessToken}` }, cache: "no-store" });
  if (!response.ok) throw new Error("Could not read connected account");
  const profile = await response.json() as Record<string, unknown>;
  return {
    id: String(profile.sub || profile.account_id || ""),
    label: String(profile.email || profile.name || profile.nickname || "Connected account"),
  };
}

function callbackRedirect(requestUrl: URL, returnTo: string, result: string) {
  const target = new URL(returnTo, requestUrl.origin);
  target.searchParams.set("connection", result);
  return NextResponse.redirect(target);
}

function clearStateCookie(response: NextResponse, provider: "google" | "atlassian") {
  response.cookies.set(oauthCookieName(provider), "", {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: `/api/oauth/${provider}/callback`,
    maxAge: 0,
  });
}

export async function GET(request: Request, context: { params: Promise<{ provider: string }> }) {
  const url = new URL(request.url);
  const provider = parseOAuthProvider((await context.params).provider);
  if (!provider) return Response.json({ error: "Unsupported connection provider" }, { status: 404 });
  const cookieStore = await cookies();
  const rawState = cookieStore.get(oauthCookieName(provider))?.value;
  let returnTo = "/";

  try {
    if (!rawState) throw new Error("Missing OAuth state");
    const state = JSON.parse(decryptSecret(rawState)) as StoredState;
    returnTo = state.returnTo;
    const auth = await requireApiUser();
    if (!auth.user || state.userId !== auth.user.id) throw new Error("OAuth user mismatch");
    if (state.provider !== provider || state.state !== url.searchParams.get("state") || state.expiresAt < Date.now()) {
      throw new Error("Invalid OAuth state");
    }
    const code = url.searchParams.get("code");
    if (!code || url.searchParams.has("error")) throw new Error("OAuth authorization was not completed");

    const tokens = await exchangeCode(provider, code, state.verifier, url.origin);
    const profile = await accountDetails(provider, tokens.access_token);
    const metadata = provider === "atlassian"
      ? { accessibleResources: await fetch("https://api.atlassian.com/oauth/token/accessible-resources", {
          headers: { authorization: `Bearer ${tokens.access_token}` }, cache: "no-store",
        }).then(async (response) => response.ok ? response.json() : []) }
      : {};
    const db = getDb();
    await db.insert(oauthConnections).values({
      userId: auth.user.id,
      provider,
      providerAccountId: profile.id || null,
      accountLabel: profile.label,
      encryptedAccessToken: encryptSecret(tokens.access_token),
      encryptedRefreshToken: tokens.refresh_token ? encryptSecret(tokens.refresh_token) : null,
      tokenExpiresAt: tokens.expires_in ? new Date(Date.now() + tokens.expires_in * 1000) : null,
      scopesJson: tokens.scope?.split(" ").filter(Boolean) ?? [],
      metadataJson: metadata,
      updatedAt: new Date(),
    }).onConflictDoUpdate({
      target: [oauthConnections.userId, oauthConnections.provider],
      set: {
        providerAccountId: profile.id || null,
        accountLabel: profile.label,
        encryptedAccessToken: encryptSecret(tokens.access_token),
        ...(tokens.refresh_token ? { encryptedRefreshToken: encryptSecret(tokens.refresh_token) } : {}),
        tokenExpiresAt: tokens.expires_in ? new Date(Date.now() + tokens.expires_in * 1000) : null,
        scopesJson: tokens.scope?.split(" ").filter(Boolean) ?? [],
        metadataJson: metadata,
        updatedAt: new Date(),
      },
    });
    const response = callbackRedirect(url, returnTo, `${provider}:connected`);
    clearStateCookie(response, provider);
    return response;
  } catch {
    const response = callbackRedirect(url, returnTo, `${provider}:error`);
    clearStateCookie(response, provider);
    return response;
  }
}
