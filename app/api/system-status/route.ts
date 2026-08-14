import { and, count, desc, eq } from "drizzle-orm";
import { getDb } from "../../../db";
import {
  agentRuns,
  auditEvents,
  codebuddyEvents,
  codingJobs,
  decisions,
  evidenceSources,
  oauthConnections,
  orchestrationRuns,
  policies,
} from "../../../db/schema";
import { apiError, requireApiUser } from "../../../lib/auth";

function configured(...values: Array<string | undefined>) {
  return values.every((value) => Boolean(value?.trim()));
}

export async function GET() {
  const auth = await requireApiUser();
  if (!auth.user) return auth.response;

  try {
    const db = getDb();
    const userFilter = auth.user.id;
    const [
      evidenceTotal,
      googleEvidenceTotal,
      decisionTotal,
      policyTotal,
      promotedPolicyTotal,
      auditTotal,
      runTotal,
      stepTotal,
      jobTotal,
      hookEventTotal,
      latestRunRows,
      latestJobRows,
      googleRows,
      recentAuditRows,
    ] = await Promise.all([
      db.select({ value: count() }).from(evidenceSources).where(eq(evidenceSources.userId, userFilter)),
      db.select({ value: count() }).from(evidenceSources).where(and(eq(evidenceSources.userId, userFilter), eq(evidenceSources.provider, "google"))),
      db.select({ value: count() }).from(decisions).where(eq(decisions.userId, userFilter)),
      db.select({ value: count() }).from(policies).where(eq(policies.userId, userFilter)),
      db.select({ value: count() }).from(policies).where(and(eq(policies.userId, userFilter), eq(policies.status, "promoted"))),
      db.select({ value: count() }).from(auditEvents).where(eq(auditEvents.userId, userFilter)),
      db.select({ value: count() }).from(orchestrationRuns).where(eq(orchestrationRuns.userId, userFilter)),
      db.select({ value: count() }).from(agentRuns).where(eq(agentRuns.userId, userFilter)),
      db.select({ value: count() }).from(codingJobs).where(eq(codingJobs.userId, userFilter)),
      db.select({ value: count() }).from(codebuddyEvents).where(eq(codebuddyEvents.userId, userFilter)),
      db.select({ id: orchestrationRuns.id, status: orchestrationRuns.status, model: orchestrationRuns.model, createdAt: orchestrationRuns.createdAt })
        .from(orchestrationRuns)
        .where(eq(orchestrationRuns.userId, userFilter))
        .orderBy(desc(orchestrationRuns.createdAt))
        .limit(1),
      db.select({ id: codingJobs.id, status: codingJobs.status, codebuddySessionId: codingJobs.codebuddySessionId, createdAt: codingJobs.createdAt })
        .from(codingJobs)
        .where(eq(codingJobs.userId, userFilter))
        .orderBy(desc(codingJobs.createdAt))
        .limit(1),
      db.select({ accountLabel: oauthConnections.accountLabel, lastSyncedAt: oauthConnections.lastSyncedAt })
        .from(oauthConnections)
        .where(and(eq(oauthConnections.userId, userFilter), eq(oauthConnections.provider, "google")))
        .orderBy(desc(oauthConnections.updatedAt))
        .limit(20),
      db.select({ id: auditEvents.id, actor: auditEvents.actor, action: auditEvents.action, target: auditEvents.target, detail: auditEvents.detail, createdAt: auditEvents.createdAt })
        .from(auditEvents)
        .where(eq(auditEvents.userId, userFilter))
        .orderBy(desc(auditEvents.createdAt))
        .limit(8),
    ]);

    const googleConnection = googleRows[0] ?? null;
    const latestRun = latestRunRows[0] ?? null;
    const latestJob = latestJobRows[0] ?? null;
    const llmConfigured = configured(process.env.LLM_API_KEY, process.env.LLM_BASE_URL, process.env.LLM_MODEL);
    const googleConfigured = configured(process.env.GOOGLE_OAUTH_CLIENT_ID, process.env.GOOGLE_OAUTH_CLIENT_SECRET, process.env.GOOGLE_OAUTH_REDIRECT_URI);
    const codebuddyConfigured = configured(process.env.BUILDTWIN_INGEST_TOKEN, process.env.BUILDTWIN_INGEST_USER_ID);

    return Response.json({
      generatedAt: new Date().toISOString(),
      account: {
        authenticated: true,
        email: auth.user.email ?? "Authenticated user",
      },
      persistence: {
        active: true,
        evidenceCount: Number(evidenceTotal[0]?.value ?? 0),
        decisionCount: Number(decisionTotal[0]?.value ?? 0),
        policyCount: Number(policyTotal[0]?.value ?? 0),
        auditCount: Number(auditTotal[0]?.value ?? 0),
      },
      agents: {
        configured: llmConfigured,
        runCount: Number(runTotal[0]?.value ?? 0),
        stepCount: Number(stepTotal[0]?.value ?? 0),
        latestRun,
      },
      approvals: {
        jobCount: Number(jobTotal[0]?.value ?? 0),
        latestJob,
      },
      overlay: {
        configured: llmConfigured,
        evidenceCount: Number(evidenceTotal[0]?.value ?? 0),
      },
      safeguards: {
        policyCount: Number(policyTotal[0]?.value ?? 0),
        promotedCount: Number(promotedPolicyTotal[0]?.value ?? 0),
        auditCount: Number(auditTotal[0]?.value ?? 0),
        recentAudit: recentAuditRows,
      },
      google: {
        configured: googleConfigured,
        connected: Boolean(googleConnection),
        synced: Boolean(googleConnection?.lastSyncedAt),
        accountLabel: googleConnection?.accountLabel ?? null,
        lastSyncedAt: googleConnection?.lastSyncedAt?.toISOString() ?? null,
        importedEvidenceCount: Number(googleEvidenceTotal[0]?.value ?? 0),
      },
      codebuddy: {
        configured: codebuddyConfigured,
        eventCount: Number(hookEventTotal[0]?.value ?? 0),
        latestJob,
      },
    });
  } catch (error) {
    return apiError(error);
  }
}
