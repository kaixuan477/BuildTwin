import { and, asc, eq } from "drizzle-orm";
import { getDb } from "../../../../../db";
import { codingJobEvents, codingJobs } from "../../../../../db/schema";
import { apiError } from "../../../../../lib/auth";
import { requireRunner } from "../../../../../lib/runner-auth";

export const runtime = "nodejs";

export async function POST(request: Request) {
  const runner = requireRunner(request);
  if ("response" in runner) return runner.response;
  try {
    const body = (await request.json().catch(() => null)) as { runnerId?: unknown } | null;
    const runnerId = typeof body?.runnerId === "string" ? body.runnerId.trim().slice(0, 120) : "";
    if (!runnerId) return Response.json({ error: "runnerId is required." }, { status: 400 });
    const db = getDb();

    for (let attempt = 0; attempt < 3; attempt += 1) {
      const [candidate] = await db.select({ id: codingJobs.id }).from(codingJobs).where(and(
        eq(codingJobs.userId, runner.userId),
        eq(codingJobs.status, "queued"),
      )).orderBy(asc(codingJobs.createdAt)).limit(1);
      if (!candidate) return Response.json({ job: null });

      const now = new Date();
      const [claimed] = await db.update(codingJobs).set({
        status: "claimed",
        runnerId,
        startedAt: now,
        updatedAt: now,
      }).where(and(
        eq(codingJobs.id, candidate.id),
        eq(codingJobs.userId, runner.userId),
        eq(codingJobs.status, "queued"),
      )).returning();
      if (!claimed) continue;
      await db.insert(codingJobEvents).values({
        jobId: claimed.id,
        userId: runner.userId,
        eventType: "runner.claimed",
        label: `${runnerId} claimed the approved job`,
        payloadJson: { runnerId },
      });
      return Response.json({ job: claimed });
    }
    return Response.json({ job: null });
  } catch (error) {
    return apiError(error);
  }
}
