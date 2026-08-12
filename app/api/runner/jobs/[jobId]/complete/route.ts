import { and, eq } from "drizzle-orm";
import { getDb } from "../../../../../../db";
import { auditEvents, codingJobEvents, codingJobs, evidenceSources } from "../../../../../../db/schema";
import { apiError } from "../../../../../../lib/auth";
import { requireRunner } from "../../../../../../lib/runner-auth";

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function POST(request: Request, context: { params: Promise<{ jobId: string }> }) {
  const runner = requireRunner(request);
  if ("response" in runner) return runner.response;
  try {
    const jobId = (await context.params).jobId;
    if (!UUID_PATTERN.test(jobId)) return Response.json({ error: "Invalid job ID." }, { status: 400 });
    const body = (await request.json().catch(() => null)) as {
      status?: unknown; summary?: unknown; error?: unknown; sessionId?: unknown; metadata?: unknown;
    } | null;
    const status = body?.status === "completed" ? "completed" : body?.status === "failed" ? "failed" : null;
    if (!status) return Response.json({ error: "status must be completed or failed." }, { status: 400 });
    const summary = typeof body?.summary === "string" ? body.summary.trim().slice(0, 12_000) : "";
    const error = typeof body?.error === "string" ? body.error.trim().slice(0, 4_000) : "";
    const sessionId = typeof body?.sessionId === "string" ? body.sessionId.trim().slice(0, 200) : "";
    const metadata = body?.metadata && typeof body.metadata === "object" && !Array.isArray(body.metadata)
      ? body.metadata as Record<string, unknown>
      : {};

    const db = getDb();
    const [job] = await db.select().from(codingJobs).where(and(
      eq(codingJobs.id, jobId), eq(codingJobs.userId, runner.userId),
    )).limit(1);
    if (!job) return Response.json({ error: "Job not found." }, { status: 404 });
    const completedAt = new Date();
    await db.transaction(async (tx) => {
      await tx.update(codingJobs).set({
        status,
        resultSummary: summary || null,
        error: error || null,
        codebuddySessionId: sessionId || job.codebuddySessionId,
        metadataJson: metadata,
        completedAt,
        updatedAt: completedAt,
      }).where(and(eq(codingJobs.id, jobId), eq(codingJobs.userId, runner.userId)));
      await tx.insert(codingJobEvents).values({
        jobId,
        userId: runner.userId,
        eventType: status === "completed" ? "job.completed" : "job.failed",
        label: status === "completed" ? "CodeBuddy completed the approved job" : "CodeBuddy job failed",
        payloadJson: { summary, error, sessionId, ...metadata },
      });
      if (summary) {
        await tx.insert(evidenceSources).values({
          userId: runner.userId,
          provider: "codebuddy-session",
          externalId: `coding-job:${jobId}`,
          label: `CodeBuddy execution · ${jobId.slice(0, 8)}`,
          uri: `buildtwin:coding-job:${jobId}`,
          snippet: summary.slice(0, 1_800),
          isStale: false,
        }).onConflictDoUpdate({
          target: [evidenceSources.userId, evidenceSources.provider, evidenceSources.externalId],
          set: { snippet: summary.slice(0, 1_800), isStale: false },
        });
      }
      await tx.insert(auditEvents).values({
        userId: runner.userId,
        actor: `runner:${job.runnerId ?? "local"}`,
        action: `codebuddy.job.${status}`,
        target: `coding-job:${jobId}`,
        detail: summary || error || status,
      });
    });
    return Response.json({ ok: true });
  } catch (error) {
    return apiError(error);
  }
}
