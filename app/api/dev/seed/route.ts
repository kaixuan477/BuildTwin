// Development helper: creates the BuildTwin tables (if missing) and inserts the
// seed rows matching the Live surface's demo copy. Call once locally with:
//   curl -X POST http://localhost:PORT/api/dev/seed
// Safe to call more than once: it no-ops if evidence rows already exist.
import { env } from "cloudflare:workers";
import { getDb } from "../../../../db";
import { decisions, evidenceSources, policies } from "../../../../db/schema";

// D1's `.exec()` requires each statement on its own single line (no embedded
// newlines within a statement) — it splits input on newlines, not on semicolons.
const CREATE_TABLES_SQL = [
  "CREATE TABLE IF NOT EXISTS evidence_sources (id integer PRIMARY KEY AUTOINCREMENT NOT NULL, provider text NOT NULL, label text NOT NULL, uri text NOT NULL, snippet text NOT NULL, is_stale integer DEFAULT false NOT NULL, created_at text DEFAULT CURRENT_TIMESTAMP NOT NULL);",
  "CREATE TABLE IF NOT EXISTS decisions (id integer PRIMARY KEY AUTOINCREMENT NOT NULL, question text NOT NULL, summary text DEFAULT '' NOT NULL, options_json text NOT NULL, chosen_option text, decided_at text, created_at text DEFAULT CURRENT_TIMESTAMP NOT NULL);",
  "CREATE TABLE IF NOT EXISTS agent_runs (id integer PRIMARY KEY AUTOINCREMENT NOT NULL, decision_id integer NOT NULL, step_name text NOT NULL, detail text DEFAULT '' NOT NULL, status text DEFAULT 'pending' NOT NULL, output text, started_at text, completed_at text);",
  "CREATE TABLE IF NOT EXISTS policies (id integer PRIMARY KEY AUTOINCREMENT NOT NULL, version text NOT NULL, title text DEFAULT '' NOT NULL, rule_text text NOT NULL, status text DEFAULT 'candidate' NOT NULL, source_incident text, promoted_at text, created_at text DEFAULT CURRENT_TIMESTAMP NOT NULL);",
  "CREATE TABLE IF NOT EXISTS audit_events (id integer PRIMARY KEY AUTOINCREMENT NOT NULL, actor text NOT NULL, action text NOT NULL, target text, detail text, created_at text DEFAULT CURRENT_TIMESTAMP NOT NULL);",
  "CREATE TABLE IF NOT EXISTS codebuddy_events (id integer PRIMARY KEY AUTOINCREMENT NOT NULL, event_type text NOT NULL, session_id text, summary text DEFAULT '' NOT NULL, payload_json text NOT NULL, created_at text DEFAULT CURRENT_TIMESTAMP NOT NULL);",
].join("\n");

export async function POST() {
  if (!env.DB) {
    return Response.json(
      { error: "D1 binding `DB` is unavailable. Restart the dev server after setting .openai/hosting.json's d1 field." },
      { status: 500 },
    );
  }

  await env.DB.exec(CREATE_TABLES_SQL);

  const db = await getDb();
  const seeded: string[] = [];

  const existingEvidence = await db.select().from(evidenceSources).limit(1);
  if (existingEvidence.length === 0) {
    seeded.push("evidence");
    await db.insert(evidenceSources).values([
    {
      provider: "codebuddy-session",
      label: "CodeBuddy session · May 12",
      uri: "codebuddy-session:2026-05-12",
      snippet: "Workspaces stay private and owner-controlled.",
      isStale: false,
    },
    {
      provider: "schema",
      label: "schema.prisma · line 28",
      uri: "code:schema.prisma#L28",
      snippet: "Workspace.ownerId is required and unique.",
      isStale: false,
    },
    {
      provider: "confluence-doc",
      label: "Workspace model · stale",
      uri: "confluence:workspace-model",
      snippet: "All team members can edit shared workspaces.",
      isStale: true,
    },
  ]);
  }

  const existingDecisions = await db.select().from(decisions).limit(1);
  if (existingDecisions.length === 0) {
    seeded.push("decision");
    await db.insert(decisions).values({
      question: "Who can change a shared workspace?",
      summary:
        "The current product assumes one owner. Team sharing introduces permissions that do not exist yet.",
      optionsJson: JSON.stringify(["Viewers only", "Viewers + editors"]),
    });
  }

  const existingPolicies = await db.select().from(policies).limit(1);
  if (existingPolicies.length === 0) {
    seeded.push("policy");
    await db.insert(policies).values({
      version: "0.8.3",
      title: "Require tenant membership before workspace access",
      ruleText:
        "Before any workspace read or mutation, resolve the authenticated user's active membership for that workspace. Reject absent, disabled, or cross-tenant membership.",
      status: "candidate",
      sourceIncident: "Incident 04",
    });
  }

  return Response.json({ seeded: seeded.length > 0, groups: seeded });
}
