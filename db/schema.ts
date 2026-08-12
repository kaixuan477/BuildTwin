import { boolean, index, integer, jsonb, pgTable, serial, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";

const timestamps = {
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
};

export const evidenceSources = pgTable("evidence_sources", {
  id: serial("id").primaryKey(),
  userId: uuid("user_id").notNull(),
  oauthConnectionId: integer("oauth_connection_id"),
  externalId: text("external_id"),
  provider: text("provider").notNull(),
  label: text("label").notNull(),
  uri: text("uri").notNull(),
  snippet: text("snippet").notNull(),
  isStale: boolean("is_stale").notNull().default(false),
  ...timestamps,
}, (table) => [
  index("evidence_sources_user_created_idx").on(table.userId, table.createdAt),
  uniqueIndex("evidence_sources_user_provider_external_idx").on(table.userId, table.provider, table.externalId),
]);

export const oauthConnections = pgTable("oauth_connections", {
  id: serial("id").primaryKey(),
  userId: uuid("user_id").notNull(),
  provider: text("provider").notNull(),
  providerAccountId: text("provider_account_id"),
  accountLabel: text("account_label"),
  encryptedAccessToken: text("encrypted_access_token").notNull(),
  encryptedRefreshToken: text("encrypted_refresh_token"),
  tokenExpiresAt: timestamp("token_expires_at", { withTimezone: true }),
  scopesJson: jsonb("scopes_json").$type<string[]>().notNull().default([]),
  metadataJson: jsonb("metadata_json").$type<Record<string, unknown>>().notNull().default({}),
  lastSyncedAt: timestamp("last_synced_at", { withTimezone: true }),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  ...timestamps,
}, (table) => [
  uniqueIndex("oauth_connections_user_provider_idx").on(table.userId, table.provider),
  index("oauth_connections_user_idx").on(table.userId),
]);

export const decisions = pgTable("decisions", {
  id: serial("id").primaryKey(),
  userId: uuid("user_id").notNull(),
  question: text("question").notNull(),
  summary: text("summary").notNull().default(""),
  optionsJson: jsonb("options_json").$type<string[]>().notNull(),
  chosenOption: text("chosen_option"),
  decidedAt: timestamp("decided_at", { withTimezone: true }),
  ...timestamps,
}, (table) => [index("decisions_user_created_idx").on(table.userId, table.createdAt)]);

export const orchestrationRuns = pgTable("orchestration_runs", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id").notNull(),
  decisionId: integer("decision_id").references(() => decisions.id, { onDelete: "set null" }),
  objective: text("objective").notNull(),
  status: text("status").notNull().default("queued"),
  model: text("model").notNull(),
  error: text("error"),
  metadataJson: jsonb("metadata_json").$type<Record<string, unknown>>().notNull().default({}),
  startedAt: timestamp("started_at", { withTimezone: true }),
  completedAt: timestamp("completed_at", { withTimezone: true }),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  ...timestamps,
}, (table) => [index("orchestration_runs_user_created_idx").on(table.userId, table.createdAt)]);

export const agentRuns = pgTable("agent_runs", {
  id: serial("id").primaryKey(),
  userId: uuid("user_id").notNull(),
  decisionId: integer("decision_id").references(() => decisions.id, { onDelete: "cascade" }),
  orchestrationRunId: uuid("orchestration_run_id").references(() => orchestrationRuns.id, { onDelete: "cascade" }),
  sequence: integer("sequence").notNull().default(0),
  role: text("role").notNull().default("legacy_step"),
  stepName: text("step_name").notNull(),
  detail: text("detail").notNull().default(""),
  status: text("status").notNull().default("pending"),
  inputJson: jsonb("input_json").$type<Record<string, unknown>>().notNull().default({}),
  outputJson: jsonb("output_json").$type<Record<string, unknown>>(),
  output: text("output"),
  model: text("model"),
  providerRequestId: text("provider_request_id"),
  error: text("error"),
  startedAt: timestamp("started_at", { withTimezone: true }),
  completedAt: timestamp("completed_at", { withTimezone: true }),
  ...timestamps,
}, (table) => [
  index("agent_runs_user_decision_idx").on(table.userId, table.decisionId),
  index("agent_runs_orchestration_sequence_idx").on(table.orchestrationRunId, table.sequence),
]);

export const policies = pgTable("policies", {
  id: serial("id").primaryKey(),
  userId: uuid("user_id").notNull(),
  version: text("version").notNull(),
  title: text("title").notNull().default(""),
  ruleText: text("rule_text").notNull(),
  status: text("status").notNull().default("candidate"),
  sourceIncident: text("source_incident"),
  promotedAt: timestamp("promoted_at", { withTimezone: true }),
  ...timestamps,
}, (table) => [index("policies_user_created_idx").on(table.userId, table.createdAt)]);

export const auditEvents = pgTable("audit_events", {
  id: serial("id").primaryKey(),
  userId: uuid("user_id").notNull(),
  actor: text("actor").notNull(),
  action: text("action").notNull(),
  target: text("target"),
  detail: text("detail"),
  ...timestamps,
}, (table) => [index("audit_events_user_created_idx").on(table.userId, table.createdAt)]);

export const codebuddyEvents = pgTable("codebuddy_events", {
  id: serial("id").primaryKey(),
  userId: uuid("user_id").notNull(),
  eventType: text("event_type").notNull(),
  sessionId: text("session_id"),
  summary: text("summary").notNull().default(""),
  payloadJson: jsonb("payload_json").$type<Record<string, unknown>>().notNull(),
  ...timestamps,
}, (table) => [index("codebuddy_events_user_created_idx").on(table.userId, table.createdAt)]);

export const codingJobs = pgTable("coding_jobs", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id").notNull(),
  orchestrationRunId: uuid("orchestration_run_id").references(() => orchestrationRuns.id, { onDelete: "set null" }),
  objective: text("objective").notNull(),
  handoffJson: jsonb("handoff_json").$type<Record<string, unknown>>().notNull().default({}),
  policySnapshotJson: jsonb("policy_snapshot_json").$type<Array<Record<string, unknown>>>().notNull().default([]),
  status: text("status").notNull().default("queued"),
  approvedBy: text("approved_by").notNull(),
  approvedAt: timestamp("approved_at", { withTimezone: true }).notNull().defaultNow(),
  runnerId: text("runner_id"),
  codebuddySessionId: text("codebuddy_session_id"),
  resultSummary: text("result_summary"),
  error: text("error"),
  metadataJson: jsonb("metadata_json").$type<Record<string, unknown>>().notNull().default({}),
  startedAt: timestamp("started_at", { withTimezone: true }),
  completedAt: timestamp("completed_at", { withTimezone: true }),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  ...timestamps,
}, (table) => [
  index("coding_jobs_user_created_idx").on(table.userId, table.createdAt),
  index("coding_jobs_user_status_created_idx").on(table.userId, table.status, table.createdAt),
]);

export const codingJobEvents = pgTable("coding_job_events", {
  id: serial("id").primaryKey(),
  jobId: uuid("job_id").notNull().references(() => codingJobs.id, { onDelete: "cascade" }),
  userId: uuid("user_id").notNull(),
  eventType: text("event_type").notNull(),
  label: text("label").notNull().default(""),
  payloadJson: jsonb("payload_json").$type<Record<string, unknown>>().notNull().default({}),
  ...timestamps,
}, (table) => [
  index("coding_job_events_job_created_idx").on(table.jobId, table.createdAt),
  index("coding_job_events_user_created_idx").on(table.userId, table.createdAt),
]);
