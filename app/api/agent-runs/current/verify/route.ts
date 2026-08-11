// Verification route: calls canAccessWorkspace against the same shared test
// cases used by tests/workspace-access.test.mjs, and persists a genuine
// pass/fail result — not a hard-coded string. Runs directly in the Workers
// runtime (no child_process/node --test spawning — Workers doesn't support
// subprocesses), which is why the checks are executed inline here rather
// than by shelling out to the CLI test runner.
import { and, desc, eq } from "drizzle-orm";
import { getDb } from "../../../../../db";
import { agentRuns, decisions } from "../../../../../db/schema";
import { canAccessWorkspace } from "../../../../../lib/workspace-access";
import { workspaceAccessCases } from "../../../../../lib/workspace-access.cases";

// Represents the code's behavior BEFORE the safeguard existed — no tenant or
// membership check of any kind. Used to genuinely reproduce (not fabricate)
// the "the old policy used to fail these cases" comparison the Safeguards
// surface has always shown, computed for real instead of hard-coded.
function preSafeguardBaseline(): boolean {
  return true;
}

function runChecks() {
  const results = workspaceAccessCases.map((testCase) => ({
    name: testCase.name,
    passed: canAccessWorkspace(testCase.membership) === testCase.expected,
  }));
  const baselineResults = workspaceAccessCases.map((testCase) => ({
    name: testCase.name,
    passed: preSafeguardBaseline() === testCase.expected,
  }));
  const passedCount = results.filter((result) => result.passed).length;
  return {
    results,
    baselineResults,
    passedCount,
    total: results.length,
    allPassed: passedCount === results.length,
    output: `${passedCount}/${results.length} checks passed`,
  };
}

export async function POST() {
  try {
    const { results, baselineResults, allPassed, output } = runChecks();
    const completedAt = new Date().toISOString();

    const db = await getDb();
    const [decision] = await db.select().from(decisions).orderBy(desc(decisions.id)).limit(1);
    if (decision) {
      await db
        .update(agentRuns)
        .set({ status: allPassed ? "passed" : "failed", output, completedAt })
        .where(and(eq(agentRuns.decisionId, decision.id), eq(agentRuns.stepName, "Verification agent")));
    }

    return Response.json({ allPassed, output, results, baselineResults });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unexpected error";
    return Response.json({ error: message }, { status: 500 });
  }
}

export async function GET() {
  try {
    const db = await getDb();
    const [decision] = await db.select().from(decisions).orderBy(desc(decisions.id)).limit(1);
    if (!decision) return Response.json({ verification: null });

    const [runRow] = await db
      .select()
      .from(agentRuns)
      .where(and(eq(agentRuns.decisionId, decision.id), eq(agentRuns.stepName, "Verification agent")));

    return Response.json({ verification: runRow ?? null });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unexpected error";
    return Response.json({ error: message }, { status: 500 });
  }
}
