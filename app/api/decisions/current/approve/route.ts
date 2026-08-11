import { desc, eq } from "drizzle-orm";
import { getDb } from "../../../../../db";
import { agentRuns, auditEvents, decisions } from "../../../../../db/schema";

const RUN_STEPS = [
  { name: "Cue director", detail: "Locks the approved roles decision" },
  { name: "Build agent", detail: "Adds membership roles and route checks" },
  { name: "Verification agent", detail: "Runs tenant-boundary acceptance suite" },
  { name: "Safeguard curator", detail: "Records the verified authorization rule" },
];

export async function POST(request: Request) {
  try {
    const payload = (await request.json()) as { chosenOption?: string };
    const chosenOption = payload.chosenOption?.trim();
    if (!chosenOption) {
      return Response.json({ error: "chosenOption is required" }, { status: 400 });
    }

    const db = await getDb();
    const [decision] = await db.select().from(decisions).orderBy(desc(decisions.id)).limit(1);
    if (!decision) {
      return Response.json({ error: "No decision to approve yet. Call /api/dev/seed first." }, { status: 404 });
    }

    const decidedAt = new Date().toISOString();
    await db
      .update(decisions)
      .set({ chosenOption, decidedAt })
      .where(eq(decisions.id, decision.id));

    // Cue director and Build agent are represented as immediately actioned here;
    // Verification agent stays "pending" until the real verification route
    // (see app/api/agent-runs/current/verify) advances/completes it.
    await db.insert(agentRuns).values(
      RUN_STEPS.map((step, index) => ({
        decisionId: decision.id,
        stepName: step.name,
        detail: step.detail,
        status: index < 2 ? "passed" : "pending",
        startedAt: decidedAt,
        completedAt: index < 2 ? decidedAt : null,
      })),
    );

    await db.insert(auditEvents).values({
      actor: "human:owner",
      action: "decision.approved",
      target: `decision:${decision.id}`,
      detail: `Approved "${chosenOption}" for "${decision.question}"`,
    });

    return Response.json({ decision: { ...decision, chosenOption, decidedAt } });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unexpected error";
    return Response.json({ error: message }, { status: 500 });
  }
}
