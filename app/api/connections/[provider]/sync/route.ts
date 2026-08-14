import { apiError, requireApiUser } from "../../../../../lib/auth";
import { syncOAuthEvidence } from "../../../../../lib/oauth/sync";
import { parseOAuthProvider } from "../../../../../lib/oauth/types";

export async function POST(_request: Request, context: { params: Promise<{ provider: string }> }) {
  const auth = await requireApiUser();
  if (!auth.user) return auth.response;
  const provider = parseOAuthProvider((await context.params).provider);
  if (!provider) return Response.json({ error: "Unsupported connection provider" }, { status: 404 });
  try {
    const synced = await syncOAuthEvidence(auth.user.id, provider);
    return Response.json({ ok: true, provider, synced, lastSyncedAt: new Date().toISOString() });
  } catch (error) {
    return apiError(error);
  }
}
