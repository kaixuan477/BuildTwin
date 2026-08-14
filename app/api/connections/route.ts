import { eq } from "drizzle-orm";
import { getDb } from "../../../db";
import { oauthConnections } from "../../../db/schema";
import { apiError, requireApiUser } from "../../../lib/auth";
import { oauthProviders, providerLabels } from "../../../lib/oauth/types";

export async function GET() {
  const auth = await requireApiUser();
  if (!auth.user) return auth.response;
  try {
    const rows = await getDb().select({
      provider: oauthConnections.provider,
      accountLabel: oauthConnections.accountLabel,
      lastSyncedAt: oauthConnections.lastSyncedAt,
    }).from(oauthConnections).where(eq(oauthConnections.userId, auth.user.id));
    const byProvider = new Map(rows.map((row) => [row.provider, row]));
    return Response.json({
      connections: oauthProviders.map((provider) => {
        const row = byProvider.get(provider);
        const configured = provider === "google"
          ? Boolean(process.env.GOOGLE_OAUTH_CLIENT_ID && process.env.GOOGLE_OAUTH_CLIENT_SECRET)
          : Boolean(process.env.ATLASSIAN_OAUTH_CLIENT_ID && process.env.ATLASSIAN_OAUTH_CLIENT_SECRET);
        return {
          provider,
          configured,
          status: row ? "connected" : "disconnected",
          label: providerLabels[provider],
          ...(row?.accountLabel ? { accountLabel: row.accountLabel } : {}),
          ...(row?.lastSyncedAt ? { lastSyncedAt: row.lastSyncedAt.toISOString() } : {}),
        };
      }),
    });
  } catch (error) {
    return apiError(error);
  }
}
