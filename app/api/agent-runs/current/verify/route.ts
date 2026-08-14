import { and, desc, eq } from "drizzle-orm";
import { getDb } from "../../../../../db";
import { agentRuns, decisions } from "../../../../../db/schema";
import { apiError, requireApiUser } from "../../../../../lib/auth";
import { canAccessWorkspace } from "../../../../../lib/workspace-access";
import { workspaceAccessCases } from "../../../../../lib/workspace-access.cases";

function runChecks() {
  const results = workspaceAccessCases.map((testCase) => ({
    name: testCase.name,
    passed: canAccessWorkspace(testCase.membership) === testCase.expected,
  }));
  const baselineResults = workspaceAccessCases.map((testCase) => ({
    name: testCase.name,
    passed: true === testCase.expected,
  }));
  const passedCount = results.filter((result) => result.passed).length;
  return {
    results,
    baselineResults,
    allPassed: passedCount === results.length,
    output: `${passedCount}/${results.length} checks passed`,
  };
}

async function currentDecisionAndRun(userId: string) {
  const db = getDb();
  const [decision] = await db.select().from(decisions)
    .where(eq(decisions.userId, userId))
    .orderBy(desc(decisions.createdAt))
    .limit(1);
  if (!decision) return { decision: null, run: null };
  const [run] = await db.select().from(agentRuns).where(and(
    eq(agentRuns.userId, userId),
    eq(agentRuns.decisionId, decision.id),
    eq(agentRuns.stepName, "Verification agent"),
  )).limit(1);
  return { decision, run: run ?? null };
}

export async function POST() {
  const auth = await requireApiUser();
  if (!auth.user) return auth.response;
  try {
    const { results, baselineResults, allPassed, output } = runChecks();
    const { decision } = await currentDecisionAndRun(auth.user.id);
    if (decision) {
      await getDb().update(agentRuns)
        .set({ status: allPassed ? "passed" : "failed", output, completedAt: new Date() })
        .where(and(
          eq(agentRuns.userId, auth.user.id),
          eq(agentRuns.decisionId, decision.id),
          eq(agentRuns.stepName, "Verification agent"),
        ));
    }
    return Response.json({ allPassed, output, results, baselineResults });
  } catch (error) {
    return apiError(error);
  }
}

export async function GET() {
  const auth = await requireApiUser();
  if (!auth.user) return auth.response;
  try {
    const { run } = await currentDecisionAndRun(auth.user.id);
    return Response.json({ verification: run });
  } catch (error) {
    return apiError(error);
  }
}
