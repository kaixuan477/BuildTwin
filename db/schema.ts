// BuildTwin real data layer: evidence, decisions, agent runs, policies, audit.
// Schema for BuildTwin's real data layer (evidence, decisions, agent runs,
// policies, audit events, CodeBuddy session events).
import { sql } from "drizzle-orm";
import { integer, sqliteTable, text } from "drizzle-orm/sqlite-core";

export const evidenceSources = sqliteTable("evidence_sources", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  provider: text("provider").notNull(),
  label: text("label").notNull(),
  uri: text("uri").notNull(),
  snippet: text("snippet").notNull(),
  isStale: integer("is_stale", { mode: "boolean" }).notNull().default(false),
  createdAt: text("created_at").notNull().default(sql`CURRENT_TIMESTAMP`),
});

export const decisions = sqliteTable("decisions", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  question: text("question").notNull(),
  summary: text("summary").notNull().default(""),
  optionsJson: text("options_json").notNull(),
  chosenOption: text("chosen_option"),
  decidedAt: text("decided_at"),
  createdAt: text("created_at").notNull().default(sql`CURRENT_TIMESTAMP`),
});

export const agentRuns = sqliteTable("agent_runs", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  decisionId: integer("decision_id").notNull(),
  stepName: text("step_name").notNull(),
  detail: text("detail").notNull().default(""),
  status: text("status").notNull().default("pending"),
  output: text("output"),
  startedAt: text("started_at"),
  completedAt: text("completed_at"),
});

export const policies = sqliteTable("policies", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  version: text("version").notNull(),
  title: text("title").notNull().default(""),
  ruleText: text("rule_text").notNull(),
  status: text("status").notNull().default("candidate"),
  sourceIncident: text("source_incident"),
  promotedAt: text("promoted_at"),
  createdAt: text("created_at").notNull().default(sql`CURRENT_TIMESTAMP`),
});

export const auditEvents = sqliteTable("audit_events", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  actor: text("actor").notNull(),
  action: text("action").notNull(),
  target: text("target"),
  detail: text("detail"),
  createdAt: text("created_at").notNull().default(sql`CURRENT_TIMESTAMP`),
});

// Raw capture of real CodeBuddy session events, fed by .codebuddy/settings.json
// hooks (UserPromptSubmit, PostToolUse, SessionEnd). This is what turns the
// Live surface's "evidence" from fictional seed text into genuinely recalled
// vibe-coding session data.
export const codebuddyEvents = sqliteTable("codebuddy_events", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  eventType: text("event_type").notNull(),
  sessionId: text("session_id"),
  summary: text("summary").notNull().default(""),
  payloadJson: text("payload_json").notNull(),
  createdAt: text("created_at").notNull().default(sql`CURRENT_TIMESTAMP`),
});


