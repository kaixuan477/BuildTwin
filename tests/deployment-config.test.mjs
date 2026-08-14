import assert from "node:assert/strict";
import { access, readFile } from "node:fs/promises";
import test from "node:test";

const root = new URL("../", import.meta.url);

test("uses the Vercel Next.js runtime and reproducible React versions", async () => {
  const packageJson = JSON.parse(await readFile(new URL("../package.json", import.meta.url), "utf8"));
  assert.equal(packageJson.scripts.dev, "next dev");
  assert.equal(packageJson.scripts.build, "next build");
  assert.equal(packageJson.dependencies.next, "16.3.0");
  assert.equal(packageJson.dependencies.react, "19.2.8");
  assert.equal(packageJson.dependencies["react-dom"], "19.2.8");
  assert.ok(packageJson.dependencies["@supabase/ssr"]);
  assert.ok(packageJson.dependencies.postgres);
  assert.equal(packageJson.dependencies.vinext, undefined);
  await assert.rejects(access(new URL("../vite.config.ts", import.meta.url)));
  await assert.rejects(access(new URL("../worker/index.ts", import.meta.url)));
});

test("keeps secrets out of source and documents all deployment variables", async () => {
  const [template, gitignore, hooks, manifest, schema, proxy] = await Promise.all([
    readFile(new URL("../.env.example", import.meta.url), "utf8"),
    readFile(new URL("../.gitignore", import.meta.url), "utf8"),
    readFile(new URL("../codebuddy-plugin/hooks/hooks.json", import.meta.url), "utf8"),
    readFile(new URL("../codebuddy-plugin/.codebuddy-plugin/plugin.json", import.meta.url), "utf8"),
    readFile(new URL("../db/schema.ts", import.meta.url), "utf8"),
    readFile(new URL("../proxy.ts", import.meta.url), "utf8"),
  ]);
  for (const key of ["NEXT_PUBLIC_SUPABASE_URL", "NEXT_PUBLIC_SUPABASE_ANON_KEY", "DATABASE_URL", "BUILDTWIN_INGEST_TOKEN", "BUILDTWIN_INGEST_USER_ID", "LLM_API_KEY", "LLM_BASE_URL", "LLM_MODEL"]) {
    assert.match(template, new RegExp(key));
  }
  assert.match(gitignore, /\.env\*/);
  assert.match(gitignore, /!\.env\.example/);
  assert.match(hooks, /buildtwin-hook\.mjs/);
  assert.match(manifest, /"ingest_token"/);
  assert.match(schema, /userId: uuid\("user_id"\)\.notNull\(\)/);
  assert.match(proxy, /refreshSession/);
  assert.doesNotMatch(template, /eyJ[A-Za-z0-9_-]{20,}/);
});

test("includes the automatic CodeBuddy plugin bridge without an SDK runner", async () => {
  const [packageJson, hook, hooks, command, eventRoute, migration] = await Promise.all([
    readFile(new URL("../package.json", import.meta.url), "utf8").then(JSON.parse),
    readFile(new URL("../codebuddy-plugin/scripts/buildtwin-hook.mjs", import.meta.url), "utf8"),
    readFile(new URL("../codebuddy-plugin/hooks/hooks.json", import.meta.url), "utf8"),
    readFile(new URL("../codebuddy-plugin/commands/sync.md", import.meta.url), "utf8"),
    readFile(new URL("../app/api/codebuddy-events/route.ts", import.meta.url), "utf8"),
    readFile(new URL("../supabase/migrations/202608120004_codebuddy_runner.sql", import.meta.url), "utf8"),
  ]);
  assert.equal(packageJson.dependencies["@tencent-ai/agent-sdk"], undefined);
  assert.equal(packageJson.dependencies["@tencent-ai/codebuddy-code"], undefined);
  assert.equal(packageJson.scripts["runner:codebuddy"], undefined);
  assert.match(hook, /CODEBUDDY_PLUGIN_OPTION_INGEST_TOKEN/);
  assert.match(hook, /\.codebuddy", "buildtwin\.json/);
  assert.match(hook, /sanitizedToolPayload/);
  assert.match(hooks, /"SessionStart"/);
  assert.match(hooks, /"UserPromptSubmit"/);
  assert.match(hooks, /"PostToolUse"/);
  assert.match(hooks, /"Stop"/);
  assert.match(command, /buildtwin-context/);
  assert.match(eventRoute, /finalizeExecutionRuntime/);
  assert.match(eventRoute, /contextForCodeBuddy/);
  assert.match(migration, /create table if not exists public\.coding_jobs/);
  assert.match(migration, /create table if not exists public\.coding_job_events/);
  assert.match(migration, /enable row level security/g);
});

test("orders verification and learning after captured CodeBuddy results", async () => {
  const runtime = await readFile(new URL("../lib/agent-runtime.ts", import.meta.url), "utf8");
  const planningStart = runtime.indexOf("export async function executePlanningRuntime");
  const finalizationStart = runtime.indexOf("export async function finalizeExecutionRuntime");
  assert.ok(planningStart >= 0);
  assert.ok(finalizationStart > planningStart);
  const planningBody = runtime.slice(planningStart, finalizationStart);
  const finalizationBody = runtime.slice(finalizationStart);
  assert.match(planningBody, /status: "awaiting_approval"/);
  assert.doesNotMatch(planningBody, /role: "verifier"/);
  assert.doesNotMatch(planningBody, /role: "safeguard_curator"/);
  assert.match(finalizationBody, /job\.status !== "completed" && job\.status !== "failed"/);
  assert.match(finalizationBody, /role: "verifier"/);
  assert.match(finalizationBody, /role: "safeguard_curator"/);
});

test("includes account isolation and RLS migration", async () => {
  const [migration, setup] = await Promise.all([
    readFile(new URL("../supabase/migrations/202608120001_buildtwin.sql", import.meta.url), "utf8"),
    readFile(new URL("../supabase/setup.sql", import.meta.url), "utf8"),
  ]);
  assert.match(migration, /references auth\.users\(id\) on delete cascade/g);
  assert.match(migration, /enable row level security/g);
  assert.match(migration, /auth\.uid\(\)/g);
  assert.match(migration, /revoke all .* from anon/s);
  assert.match(setup, /^-- BuildTwin one-shot schema/);
  assert.match(setup, /create table if not exists public\.oauth_connections/);
  assert.match(setup, /create table if not exists public\.orchestration_runs/);
  assert.match(setup, /create table if not exists public\.coding_jobs/);
  assert.match(setup, /grant select, insert, update, delete .* to authenticated/s);
  assert.match(setup, /commit;\s*$/);
});

void root;
