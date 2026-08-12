# BuildTwin

**Vibe code without losing ownership of your product.**

BuildTwin is the cross-context memory, meeting, and governed-improvement layer
around AI coding tools. Coding remains in CodeBuddy, Codex, Claude Code, or the
developer's tool of choice. This repository contains the authenticated web
control plane, real enterprise evidence adapters, and a local CodeBuddy runner.

## What is real in this scaffold

- Supabase email/password authentication with server-managed sessions
- user-isolated decisions, evidence, agent runs, policies, audit records, and
  CodeBuddy events in Supabase Postgres
- authenticated human approvals and policy promotion
- bearer-token authentication for background coding-tool hooks
- executable safeguard verification
- Google Drive/Docs and Atlassian Jira/Confluence OAuth retrieval
- a six-call, persisted specialist runtime with inspectable handoffs
- human-approved CodeBuddy jobs executed in a selected local repository
- streamed CodeBuddy tool evidence, results, cost metadata, and audit history
- a Vercel-native Next.js application

Meeting audio capture, arbitrary enterprise adapters, and export to
Codex/Claude Code remain explicit implementation work.

## Local setup

Requirements: Node.js 22+, npm, a Supabase project.

1. Copy the environment template:

   ```bash
   cp .env.example .env.local
   ```

2. In Supabase, open **SQL Editor** and run every file under
   `supabase/migrations` in filename order. The fourth migration adds the local
   CodeBuddy job queue and event ledger.

3. Add your Supabase URL, public anon/publishable key, transaction-pooler
   `DATABASE_URL`, and generated ingestion secret to `.env.local`.

4. Install and run:

   ```bash
   npm ci
   npm run dev
   ```

5. Create an account at `http://localhost:3000/login`. If Supabase email
   confirmation is enabled, add `http://localhost:3000/auth/callback` to the
   project's allowed redirect URLs.

The first authenticated visit creates an isolated synthetic demo workspace for
that user. No production customer data is fabricated.

## Supabase configuration

Use the **transaction pooler** connection string on Vercel. Direct database
connections can exhaust Postgres under serverless concurrency. Keep
`sslmode=require` and never expose `DATABASE_URL` through a `NEXT_PUBLIC_`
variable.

The checked-in migration:

- creates the six product tables;
- links every record to `auth.users`;
- adds account-scoped indexes;
- enables Row Level Security;
- installs owner-only policies;
- removes anonymous table access.

The server also scopes every query by the verified Supabase user ID. This is
intentional defense in depth because server-side database roles may bypass RLS.

## Deploy to Vercel

1. Import `kaixuan477/BuildTwin` into Vercel.
2. Set the root directory to the repository root.
3. Add all variables from `.env.example` under Project Settings → Environment
   Variables for Preview and Production.
4. Deploy. Vercel detects Next.js; `vercel.json` pins `npm ci` and
   `npm run build`.
5. In Supabase Auth → URL Configuration, set:
   - Site URL: your production Vercel URL
   - Redirect URL: `https://YOUR_DOMAIN/auth/callback`
   - Add Preview redirect patterns only if preview login is required.
6. Create your account, copy its UUID from Supabase Authentication → Users,
   and set it as both `BUILDTWIN_INGEST_USER_ID` and
   `BUILDTWIN_RUNNER_USER_ID` in Vercel.

Do not deploy until `DATABASE_URL`, the two public Supabase values, and the
ingestion credentials are configured; the build succeeds without secrets, but
authenticated runtime requests require them.

## CodeBuddy adapter

The hooks in [`.codebuddy/settings.json`](.codebuddy/settings.json) send
`UserPromptSubmit`, `PostToolUse`, and `SessionEnd` events to the deployed API.
The CodeBuddy environment needs:

```bash
export BUILDTWIN_API_URL="https://YOUR_DOMAIN"
export BUILDTWIN_INGEST_TOKEN="THE_SAME_SECRET_CONFIGURED_IN_VERCEL"
```

The hook fails open after three seconds so BuildTwin does not block coding when
the control plane is unavailable. Rotate the ingestion token in both places if
it is exposed.

## Local CodeBuddy runner

The website cannot access files on a user's Mac. The runner is the narrow,
authenticated bridge that claims a human-approved job, invokes the official
CodeBuddy Agent SDK inside one selected repository, and streams tool evidence
back to the Vercel control plane.

1. Login to the CodeBuddy CLI once. The runner uses the SDK-bundled CLI but
   reuses the normal `~/.codebuddy` account:

   ```bash
   npx codebuddy
   ```

2. Add the runner variables to `.env.local`, using the same runner token and
   owner UUID configured in Vercel:

   ```bash
   BUILDTWIN_API_URL=https://YOUR_DOMAIN
   BUILDTWIN_RUNNER_TOKEN=YOUR_PRIVATE_RUNNER_SECRET
   BUILDTWIN_RUNNER_USER_ID=YOUR_SUPABASE_AUTH_USER_UUID
   BUILDTWIN_PROJECT_PATH=/absolute/path/to/the/demo/repository
   BUILDTWIN_RUNNER_ID=demo-mac
   ```

3. Export those values into the shell, or use your preferred environment
   loader, then start the companion:

   ```bash
   npm run runner:codebuddy
   ```

4. In BuildTwin, complete the six-agent planning run, inspect its handoff, and
   select **Approve & run in CodeBuddy**. The runner claims it within seconds.

The runner confines file operations to `BUILDTWIN_PROJECT_PATH`, blocks known
destructive or privileged shell commands, injects every promoted safeguard,
caps turns and budget, and never deploys or pushes code.

## Scripts

- `npm run dev` — local Next.js development
- `npm run build` — Vercel-compatible production build
- `npm start` — run the production build
- `npm run lint` — ESLint
- `npm run typecheck` — TypeScript verification
- `npm run runner:codebuddy` — start the local CodeBuddy execution companion
- `npm test` — configuration and authorization tests
- `npm run db:generate` — generate Drizzle Postgres migrations

## Architecture

```text
Meeting client / enterprise platforms
        │ OAuth + signed ingestion
        ▼
Vercel Next.js control plane
        ├── Supabase Auth session
        ├── authenticated API routes
        └── Drizzle → Supabase transaction pooler
                         │
                         ▼
                 Supabase Postgres
                 user-scoped records + approved jobs
                         ▲
                         │ claimed jobs + streamed evidence
                  Local BuildTwin runner
                         │ CodeBuddy Agent SDK
                         ▼
                  Selected local repository
```
