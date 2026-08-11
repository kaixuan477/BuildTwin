// Assembles the "product twin" — the single traceability view the founding
// pitch called the demo's "visual reveal": one decision, followed all the way
// through to evidence, verification, and the safeguard it's now constrained
// by. Every field here is read from real tables (no fixture data) — see
// See README.md for the full architecture.
import { and, desc, eq } from "drizzle-orm";
import { getDb } from "../../../../db";
import { agentRuns, decisions, evidenceSources, policies } from "../../../../db/schema";

export async function GET() {
  try {
    const db = await getDb();

    const [decision] = await db.select().from(decisions).orderBy(desc(decisions.id)).limit(1);
    const evidence = await db.select().from(evidenceSources);
    const [policy] = await db.select().from(policies).orderBy(desc(policies.id)).limit(1);

    let verification = null;
    if (decision) {
      const [runRow] = await db
        .select()
        .from(agentRuns)
        .where(and(eq(agentRuns.decisionId, decision.id), eq(agentRuns.stepName, "Verification agent")));
      verification = runRow ?? null;
    }

    return Response.json({ decision: decision ?? null, evidence, verification, policy: policy ?? null });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unexpected error";
    return Response.json({ error: message }, { status: 500 });
  }
}
