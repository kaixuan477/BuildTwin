import { and, asc, desc, eq, inArray } from "drizzle-orm";
import { getDb } from "../../../db";
import { agentRuns, orchestrationRuns } from "../../../db/schema";
import { AgentRuntimeFailedError, executePlanningRuntime } from "../../../lib/agent-runtime";
import { apiError, requireApiUser } from "../../../lib/auth";
import { LlmConfigurationError } from "../../../lib/llm";

export const runtime = "nodejs";
export const maxDuration = 300;

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function POST(request: Request) {
  const auth = await requireApiUser();
  if (!auth.user) return auth.response;

  try {
    const body = (await request.json().catch(() => null)) as { objective?: unknown; decisionId?: unknown } | null;
    if (!body) return Response.json({ error: "A JSON request body is required." }, { status: 400 });
    const objective = typeof body.objective === "string" ? body.objective.trim() : undefined;
    const decisionId = typeof body.decisionId === "number" && Number.isInteger(body.decisionId) ? body.decisionId : undefined;
    if (objective && objective.length > 8_000) {
      return Response.json({ error: "objective must be 8,000 characters or fewer." }, { status: 400 });
    }
    if (!objective && body.decisionId !== undefined && decisionId === undefined) {
      return Response.json({ error: "decisionId must be an integer." }, { status: 400 });
    }

    const run = await executePlanningRuntime({
      userId: auth.user.id,
      userLabel: auth.user.email ?? auth.user.id,
      objective,
      decisionId,
    });
    return Response.json({ run }, { status: 201 });
  } catch (error) {
    if (error instanceof LlmConfigurationError) {
      return Response.json({ error: error.message }, { status: 503 });
    }
    if (error instanceof AgentRuntimeFailedError) {
      return Response.json({ error: error.message, runId: error.runId, status: "failed" }, { status: 502 });
    }
    if (error instanceof Error && /approved|objective|decision/.test(error.message)) {
      return Response.json({ error: error.message }, { status: 400 });
    }
    return apiError(error);
  }
}

export async function GET(request: Request) {
  const auth = await requireApiUser();
  if (!auth.user) return auth.response;

  try {
    const params = new URL(request.url).searchParams;
    const runId = params.get("runId")?.trim();
    if (runId && !UUID_PATTERN.test(runId)) return Response.json({ error: "runId must be a UUID." }, { status: 400 });
    const requestedLimit = Number.parseInt(params.get("limit") ?? "10", 10);
    const limit = Number.isFinite(requestedLimit) ? Math.min(Math.max(requestedLimit, 1), 25) : 10;
    const db = getDb();
    const filters = [eq(orchestrationRuns.userId, auth.user.id)];
    if (runId) filters.push(eq(orchestrationRuns.id, runId));
    const runs = await db.select().from(orchestrationRuns)
      .where(and(...filters))
      .orderBy(desc(orchestrationRuns.createdAt))
      .limit(runId ? 1 : limit);
    const steps = runs.length === 0 ? [] : await db.select().from(agentRuns)
      .where(and(
        eq(agentRuns.userId, auth.user.id),
        inArray(agentRuns.orchestrationRunId, runs.map((run) => run.id)),
      ))
      .orderBy(asc(agentRuns.sequence), asc(agentRuns.createdAt));
    const hydrated = runs.map((run) => ({
      ...run,
      steps: steps.filter((step) => step.orchestrationRunId === run.id),
    }));
    return Response.json({ current: hydrated[0] ?? null, recent: hydrated });
  } catch (error) {
    return apiError(error);
  }
}
