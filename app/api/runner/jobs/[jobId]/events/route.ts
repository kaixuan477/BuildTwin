import { and, eq } from "drizzle-orm";
import { getDb } from "../../../../../../db";
import { codingJobEvents, codingJobs } from "../../../../../../db/schema";
import { apiError } from "../../../../../../lib/auth";
import { requireRunner } from "../../../../../../lib/runner-auth";

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const ALLOWED_EVENT_TYPES = new Set([
  "runner.started", "codebuddy.session", "codebuddy.assistant", "codebuddy.tool", "codebuddy.tool_result",
  "codebuddy.status", "codebuddy.result", "runner.safeguards", "runner.stderr",
]);

export async function POST(request: Request, context: { params: Promise<{ jobId: string }> }) {
  const runner = requireRunner(request);
  if ("response" in runner) return runner.response;
  try {
    const jobId = (await context.params).jobId;
    if (!UUID_PATTERN.test(jobId)) return Response.json({ error: "Invalid job ID." }, { status: 400 });
    const body = (await request.json().catch(() => null)) as {
      eventType?: unknown; label?: unknown; payload?: unknown; sessionId?: unknown;
    } | null;
    const eventType = typeof body?.eventType === "string" ? body.eventType : "";
    const label = typeof body?.label === "string" ? body.label.trim().slice(0, 500) : "";
    const payload = body?.payload && typeof body.payload === "object" && !Array.isArray(body.payload)
      ? body.payload as Record<string, unknown>
      : {};
    if (!ALLOWED_EVENT_TYPES.has(eventType)) return Response.json({ error: "Unsupported runner event." }, { status: 400 });

    const db = getDb();
    const [job] = await db.select({ id: codingJobs.id }).from(codingJobs).where(and(
      eq(codingJobs.id, jobId), eq(codingJobs.userId, runner.userId),
    )).limit(1);
    if (!job) return Response.json({ error: "Job not found." }, { status: 404 });
    const sessionId = typeof body?.sessionId === "string" ? body.sessionId.trim().slice(0, 200) : "";
    await db.transaction(async (tx) => {
      await tx.insert(codingJobEvents).values({ jobId, userId: runner.userId, eventType, label, payloadJson: payload });
      await tx.update(codingJobs).set({
        status: "running",
        updatedAt: new Date(),
        ...(sessionId ? { codebuddySessionId: sessionId } : {}),
      }).where(and(eq(codingJobs.id, jobId), eq(codingJobs.userId, runner.userId)));
    });
    return Response.json({ ok: true });
  } catch (error) {
    return apiError(error);
  }
}
