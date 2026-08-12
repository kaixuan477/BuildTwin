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
  const [template, gitignore, settings, schema, proxy] = await Promise.all([
    readFile(new URL("../.env.example", import.meta.url), "utf8"),
    readFile(new URL("../.gitignore", import.meta.url), "utf8"),
    readFile(new URL("../.codebuddy/settings.json", import.meta.url), "utf8"),
    readFile(new URL("../db/schema.ts", import.meta.url), "utf8"),
    readFile(new URL("../proxy.ts", import.meta.url), "utf8"),
  ]);
  for (const key of ["NEXT_PUBLIC_SUPABASE_URL", "NEXT_PUBLIC_SUPABASE_ANON_KEY", "DATABASE_URL", "BUILDTWIN_INGEST_TOKEN", "BUILDTWIN_INGEST_USER_ID", "BUILDTWIN_RUNNER_TOKEN", "BUILDTWIN_RUNNER_USER_ID"]) {
    assert.match(template, new RegExp(key));
  }
  assert.match(gitignore, /\.env\*/);
  assert.match(gitignore, /!\.env\.example/);
  assert.match(settings, /Authorization: Bearer \$BUILDTWIN_INGEST_TOKEN/);
  assert.match(schema, /userId: uuid\("user_id"\)\.notNull\(\)/);
  assert.match(proxy, /refreshSession/);
  assert.doesNotMatch(template, /eyJ[A-Za-z0-9_-]{20,}/);
});

test("includes the real CodeBuddy execution bridge", async () => {
  const [packageJson, runner, migration] = await Promise.all([
    readFile(new URL("../package.json", import.meta.url), "utf8").then(JSON.parse),
    readFile(new URL("../scripts/codebuddy-runner.mjs", import.meta.url), "utf8"),
    readFile(new URL("../supabase/migrations/202608120004_codebuddy_runner.sql", import.meta.url), "utf8"),
  ]);
  assert.ok(packageJson.dependencies["@tencent-ai/agent-sdk"]);
  assert.match(packageJson.scripts["runner:codebuddy"], /scripts\/codebuddy-runner\.mjs/);
  assert.match(runner, /query\(\{/);
  assert.match(runner, /BUILDTWIN_PROJECT_PATH/);
  assert.match(runner, /dangerousCommand/);
  assert.match(migration, /create table if not exists public\.coding_jobs/);
  assert.match(migration, /create table if not exists public\.coding_job_events/);
  assert.match(migration, /enable row level security/g);
});

test("includes account isolation and RLS migration", async () => {
  const sql = await readFile(new URL("../supabase/migrations/202608120001_buildtwin.sql", import.meta.url), "utf8");
  assert.match(sql, /references auth\.users\(id\) on delete cascade/g);
  assert.match(sql, /enable row level security/g);
  assert.match(sql, /auth\.uid\(\)/g);
  assert.match(sql, /revoke all .* from anon/s);
});

void root;
