import { and, desc, eq } from "drizzle-orm";
import { getDb } from "../../../../db";
import { agentRuns, decisions, evidenceSources, policies } from "../../../../db/schema";
import { apiError, requireApiUser } from "../../../../lib/auth";

export async function GET() {
  const auth = await requireApiUser();
  if (!auth.user) return auth.response;
  try {
    const db = getDb();
    const decisionPromise = db.select().from(decisions)
      .where(eq(decisions.userId, auth.user.id)).orderBy(desc(decisions.createdAt)).limit(1);
    const evidencePromise = db.select().from(evidenceSources)
      .where(eq(evidenceSources.userId, auth.user.id)).orderBy(desc(evidenceSources.createdAt)).limit(100);
    const policyPromise = db.select().from(policies)
      .where(eq(policies.userId, auth.user.id)).orderBy(desc(policies.createdAt)).limit(1);
    const [[decision], evidence, [policy]] = await Promise.all([decisionPromise, evidencePromise, policyPromise]);

    let verification = null;
    if (decision) {
      [verification] = await db.select().from(agentRuns).where(and(
        eq(agentRuns.userId, auth.user.id),
        eq(agentRuns.decisionId, decision.id),
        eq(agentRuns.stepName, "Verification agent"),
      )).limit(1);
    }

    return Response.json({ decision: decision ?? null, evidence, verification: verification ?? null, policy: policy ?? null });
  } catch (error) {
    return apiError(error);
  }
}
