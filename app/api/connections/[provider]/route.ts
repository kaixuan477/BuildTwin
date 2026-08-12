import { and, eq } from "drizzle-orm";
import { getDb } from "../../../../db";
import { evidenceSources, oauthConnections } from "../../../../db/schema";
import { apiError, requireApiUser } from "../../../../lib/auth";
import { decryptSecret } from "../../../../lib/oauth/crypto";
import { parseOAuthProvider } from "../../../../lib/oauth/types";

export async function DELETE(_request: Request, context: { params: Promise<{ provider: string }> }) {
  const auth = await requireApiUser();
  if (!auth.user) return auth.response;
  const provider = parseOAuthProvider((await context.params).provider);
  if (!provider) return Response.json({ error: "Unsupported connection provider" }, { status: 404 });
  try {
    const db = getDb();
    const [connection] = await db.select().from(oauthConnections).where(and(
      eq(oauthConnections.userId, auth.user.id), eq(oauthConnections.provider, provider),
    )).limit(1);
    if (connection && provider === "google") {
      const token = decryptSecret(connection.encryptedAccessToken);
      await fetch(`https://oauth2.googleapis.com/revoke?token=${encodeURIComponent(token)}`, {
        method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, cache: "no-store",
      }).catch(() => undefined);
    }
    await db.transaction(async (tx) => {
      await tx.update(evidenceSources).set({ isStale: true }).where(and(
        eq(evidenceSources.userId, auth.user.id), eq(evidenceSources.provider, provider),
      ));
      await tx.delete(oauthConnections).where(and(
        eq(oauthConnections.userId, auth.user.id), eq(oauthConnections.provider, provider),
      ));
    });
    return Response.json({ ok: true, provider, status: "disconnected" });
  } catch (error) {
    return apiError(error);
  }
}
