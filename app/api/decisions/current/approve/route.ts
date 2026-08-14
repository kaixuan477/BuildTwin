import { and, desc, eq } from "drizzle-orm";
import { getDb } from "../../../../../db";
import { agentRuns, auditEvents, decisions } from "../../../../../db/schema";
import { apiError, requireApiUser } from "../../../../../lib/auth";

const RUN_STEPS = [
  { name: "Cue director", detail: "Locks the approved roles decision" },
  { name: "Build agent", detail: "Adds membership roles and route checks" },
  { name: "Verification agent", detail: "Runs tenant-boundary acceptance suite" },
  { name: "Safeguard curator", detail: "Records the verified authorization rule" },
];

export async function POST(request: Request) {
  const auth = await requireApiUser();
  if (!auth.user) return auth.response;

  try {
    const payload = (await request.json()) as { chosenOption?: string };
    const chosenOption = payload.chosenOption?.trim();
    if (!chosenOption) return Response.json({ error: "chosenOption is required" }, { status: 400 });

    const db = getDb();
    const [decision] = await db.select().from(decisions)
      .where(eq(decisions.userId, auth.user.id))
      .orderBy(desc(decisions.createdAt))
      .limit(1);
    if (!decision) return Response.json({ error: "No decision exists for this account. Seed the demo first." }, { status: 404 });

    const decidedAt = new Date();
    await db.transaction(async (tx) => {
      await tx.update(decisions)
        .set({ chosenOption, decidedAt })
        .where(and(eq(decisions.id, decision.id), eq(decisions.userId, auth.user.id)));
      await tx.delete(agentRuns)
        .where(and(eq(agentRuns.decisionId, decision.id), eq(agentRuns.userId, auth.user.id)));
      await tx.insert(agentRuns).values(RUN_STEPS.map((step, index) => ({
        userId: auth.user.id,
        decisionId: decision.id,
        stepName: step.name,
        detail: step.detail,
        status: index < 2 ? "passed" : "pending",
        startedAt: decidedAt,
        completedAt: index < 2 ? decidedAt : null,
      })));
      await tx.insert(auditEvents).values({
        userId: auth.user.id,
        actor: `human:${auth.user.email ?? auth.user.id}`,
        action: "decision.approved",
        target: `decision:${decision.id}`,
        detail: `Approved "${chosenOption}" for "${decision.question}"`,
      });
    });

    return Response.json({ decision: { ...decision, chosenOption, decidedAt } });
  } catch (error) {
    return apiError(error);
  }
}
