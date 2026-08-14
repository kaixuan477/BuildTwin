import { NextResponse } from "next/server";
import { requireApiUser } from "../../../../../lib/auth";
import { authorizationUrl, newOAuthState, oauthCookieName, redirectUri } from "../../../../../lib/oauth/config";
import { encryptSecret } from "../../../../../lib/oauth/crypto";
import { parseOAuthProvider } from "../../../../../lib/oauth/types";

export async function GET(request: Request, context: { params: Promise<{ provider: string }> }) {
  const auth = await requireApiUser();
  if (!auth.user) return auth.response;
  const provider = parseOAuthProvider((await context.params).provider);
  if (!provider) return Response.json({ error: "Unsupported connection provider" }, { status: 404 });

  try {
    const url = new URL(request.url);
    const requestedReturn = url.searchParams.get("returnTo") || "/";
    const returnTo = requestedReturn.startsWith("/") && !requestedReturn.startsWith("//") ? requestedReturn : "/";
    const state = newOAuthState(provider, auth.user.id, returnTo);
    const response = NextResponse.redirect(authorizationUrl(provider, redirectUri(provider, url.origin), state));
    response.cookies.set(oauthCookieName(provider), encryptSecret(JSON.stringify(state)), {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: `/api/oauth/${provider}/callback`,
      maxAge: 10 * 60,
    });
    return response;
  } catch {
    return Response.json({ error: "This connection is not configured." }, { status: 503 });
  }
}
