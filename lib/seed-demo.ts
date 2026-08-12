import { eq } from "drizzle-orm";
import { getDb } from "../db";
import { decisions, evidenceSources, policies } from "../db/schema";

export async function ensureDemoWorkspace(userId: string) {
  const db = getDb();
  const [existingEvidence, existingDecision, existingPolicy] = await Promise.all([
    db.select({ id: evidenceSources.id }).from(evidenceSources).where(eq(evidenceSources.userId, userId)).limit(1),
    db.select({ id: decisions.id }).from(decisions).where(eq(decisions.userId, userId)).limit(1),
    db.select({ id: policies.id }).from(policies).where(eq(policies.userId, userId)).limit(1),
  ]);
  const seeded: string[] = [];

  await db.transaction(async (tx) => {
    if (existingEvidence.length === 0) {
      seeded.push("evidence");
      await tx.insert(evidenceSources).values([
        { userId, provider: "codebuddy-session", label: "CodeBuddy session · May 12", uri: "codebuddy-session:2026-05-12", snippet: "Workspaces stay private and owner-controlled.", isStale: false },
        { userId, provider: "schema", label: "schema.prisma · line 28", uri: "code:schema.prisma#L28", snippet: "Workspace.ownerId is required and unique.", isStale: false },
        { userId, provider: "confluence-doc", label: "Workspace model · stale", uri: "confluence:workspace-model", snippet: "All team members can edit shared workspaces.", isStale: true },
      ]);
    }
    if (existingDecision.length === 0) {
      seeded.push("decision");
      await tx.insert(decisions).values({
        userId,
        question: "Who can change a shared workspace?",
        summary: "The current product assumes one owner. Team sharing introduces permissions that do not exist yet.",
        optionsJson: ["Viewers only", "Viewers + editors"],
      });
    }
    if (existingPolicy.length === 0) {
      seeded.push("policy");
      await tx.insert(policies).values({
        userId,
        version: "0.8.3",
        title: "Require tenant membership before workspace access",
        ruleText: "Before any workspace read or mutation, resolve the authenticated user's active membership for that workspace. Reject absent, disabled, or cross-tenant membership.",
        status: "candidate",
        sourceIncident: "Incident 04",
      });
    }
  });

  return seeded;
}
