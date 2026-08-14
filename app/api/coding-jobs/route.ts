import { and, asc, desc, eq, inArray } from "drizzle-orm";
import { getDb } from "../../../db";
import { agentRuns, auditEvents, codingJobEvents, codingJobs, orchestrationRuns, policies } from "../../../db/schema";
import { apiError, requireApiUser } from "../../../lib/auth";

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function POST(request: Request) {
  const auth = await requireApiUser();
  if (!auth.user) return auth.response;

  try {
    const body = (await request.json().catch(() => null)) as { orchestrationRunId?: unknown } | null;
    const orchestrationRunId = typeof body?.orchestrationRunId === "string" ? body.orchestrationRunId.trim() : "";
    if (!UUID_PATTERN.test(orchestrationRunId)) {
      return Response.json({ error: "Choose a completed agent run before dispatching CodeBuddy." }, { status: 400 });
    }

    const db = getDb();
    const [run] = await db.select().from(orchestrationRuns).where(and(
      eq(orchestrationRuns.id, orchestrationRunId),
      eq(orchestrationRuns.userId, auth.user.id),
    )).limit(1);
    if (!run) return Response.json({ error: "That agent run does not belong to this account." }, { status: 404 });
    if (run.status !== "awaiting_approval") {
      return Response.json({ error: "Only a completed planning handoff awaiting human approval can be sent to CodeBuddy." }, { status: 409 });
    }

    const [handoffStep, promotedPolicies] = await Promise.all([
      db.select().from(agentRuns).where(and(
        eq(agentRuns.userId, auth.user.id),
        eq(agentRuns.orchestrationRunId, run.id),
        eq(agentRuns.role, "builder_handoff"),
      )).limit(1).then((rows) => rows[0] ?? null),
      db.select().from(policies).where(and(
        eq(policies.userId, auth.user.id),
        eq(policies.status, "promoted"),
      )).orderBy(desc(policies.createdAt)).limit(20),
    ]);
    if (!handoffStep?.outputJson) {
      return Response.json({ error: "This run has no grounded CodeBuddy handoff." }, { status: 409 });
    }

    const [activeJob] = await db.select().from(codingJobs).where(and(
      eq(codingJobs.userId, auth.user.id),
      eq(codingJobs.orchestrationRunId, run.id),
      inArray(codingJobs.status, ["queued", "claimed", "running"]),
    )).limit(1);
    if (activeJob) {
      return Response.json({ error: "This handoff is already queued or running.", job: activeJob }, { status: 409 });
    }

    const policySnapshot = promotedPolicies.map((policy) => ({
      id: policy.id,
      version: policy.version,
      title: policy.title,
      rule: policy.ruleText,
    }));
    const now = new Date();
    const [job] = await db.transaction(async (tx) => {
      const [created] = await tx.insert(codingJobs).values({
        userId: auth.user.id,
        orchestrationRunId: run.id,
        objective: run.objective,
        handoffJson: handoffStep.outputJson ?? {},
        policySnapshotJson: policySnapshot,
        status: "queued",
        approvedBy: auth.user.email ?? auth.user.id,
        approvedAt: now,
      }).returning();
      await tx.insert(codingJobEvents).values({
        jobId: created.id,
        userId: auth.user.id,
        eventType: "job.approved",
        label: "Human approved CodeBuddy execution",
        payloadJson: { orchestrationRunId: run.id, policyCount: policySnapshot.length },
      });
      await tx.insert(auditEvents).values({
        userId: auth.user.id,
        actor: `human:${auth.user.email ?? auth.user.id}`,
        action: "codebuddy.job.approved",
        target: `coding-job:${created.id}`,
        detail: `Approved CodeBuddy execution with ${policySnapshot.length} promoted safeguard(s)`,
      });
      await tx.update(orchestrationRuns).set({
        status: "awaiting_codebuddy",
        updatedAt: now,
      }).where(and(
        eq(orchestrationRuns.id, run.id),
        eq(orchestrationRuns.userId, auth.user.id),
      ));
      return [created];
    });
    return Response.json({ job }, { status: 201 });
  } catch (error) {
    return apiError(error);
  }
}

export async function GET() {
  const auth = await requireApiUser();
  if (!auth.user) return auth.response;
  try {
    const db = getDb();
    const jobs = await db.select().from(codingJobs)
      .where(eq(codingJobs.userId, auth.user.id))
      .orderBy(desc(codingJobs.createdAt))
      .limit(10);
    const events = jobs.length === 0 ? [] : await db.select().from(codingJobEvents).where(and(
      eq(codingJobEvents.userId, auth.user.id),
      inArray(codingJobEvents.jobId, jobs.map((job) => job.id)),
    )).orderBy(asc(codingJobEvents.createdAt)).limit(250);
    const hydrated = jobs.map((job) => ({
      ...job,
      events: events.filter((event) => event.jobId === job.id),
    }));
    return Response.json({ current: hydrated[0] ?? null, recent: hydrated });
  } catch (error) {
    return apiError(error);
  }
}
