# BuildTwin demo setup

This is the shortest complete path to a real Supabase-backed, Vercel-hosted,
Google-connected BuildTwin demo with CodeBuddy IDE or CLI hooks.

## What works where

- The **website** is the control plane: sign-in, connectors, product memory,
  agent traces, approvals, audit, and safeguard promotion.
- **CodeBuddy IDE and CodeBuddy CLI** both support the plugin hooks used here:
  session start, prompt submit, post-tool, failure, stop, and session end.
- **GLM** performs BuildTwin's six specialist reasoning calls. It does not
  replace the model used by CodeBuddy.
- CodeBuddy still edits the local repository in its normal interface. Vercel
  never opens or modifies local source files.

## 1. Create Supabase

1. Create a Supabase project and retain its database password.
2. Open **SQL Editor → New query**.
3. Paste all of [`supabase/setup.sql`](supabase/setup.sql) and click **Run**
   once. Do not also run the four migration files on the same fresh project;
   `setup.sql` already contains them.
4. Open **Project Settings → API Keys** and copy:
   - Project URL → `NEXT_PUBLIC_SUPABASE_URL`
   - Publishable key (the legacy anon key also works) →
     `NEXT_PUBLIC_SUPABASE_ANON_KEY`
5. Open **Connect → Transaction pooler**, select URI, and copy the Postgres
   connection string. Replace its password placeholder, retain port `6543`,
   and append `?sslmode=require` if absent. This is `DATABASE_URL`.
6. Open **Authentication → Users → Add user**, create the demo user, and turn
   on **Auto confirm user**. Copy the user's UUID; it is
   `BUILDTWIN_INGEST_USER_ID`.
7. For a one-day demo, **Authentication → Providers → Email** may have email
   confirmation disabled. Keep it enabled for a real product.

The browser-facing Supabase values are not Codex keys. `DATABASE_URL` is
server-only and must never be named `NEXT_PUBLIC_DATABASE_URL`.

## 2. Prepare local environment values

Create `product/.env.local` from `.env.example`. It is already ignored by Git.
Fill these required values:

```dotenv
NEXT_PUBLIC_SUPABASE_URL=https://YOUR_PROJECT.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=YOUR_PUBLISHABLE_OR_ANON_KEY
DATABASE_URL=postgresql://postgres.YOUR_PROJECT:YOUR_URL_ENCODED_PASSWORD@YOUR_POOLER_HOST:6543/postgres?sslmode=require

BUILDTWIN_INGEST_TOKEN=GENERATE_A_RANDOM_VALUE
BUILDTWIN_INGEST_USER_ID=THE_DEMO_USER_UUID

OAUTH_ENCRYPTION_KEY=GENERATE_A_32_BYTE_VALUE

GOOGLE_OAUTH_CLIENT_ID=CONFIGURE_IN_STEP_4
GOOGLE_OAUTH_CLIENT_SECRET=CONFIGURE_IN_STEP_4
GOOGLE_OAUTH_REDIRECT_URI=http://localhost:3000/api/oauth/google/callback

LLM_API_KEY=YOUR_GLM_GATEWAY_KEY
LLM_BASE_URL=https://tbtk.asia/v1
LLM_MODEL=glm-5.2
LLM_TIMEOUT_MS=90000
```

Generate the two BuildTwin-owned secrets locally:

```bash
openssl rand -hex 32
openssl rand -base64 32
```

Use the hex output for `BUILDTWIN_INGEST_TOKEN` and the base64 output for
`OAUTH_ENCRYPTION_KEY`. They must be different values.

## 3. Deploy to Vercel

1. Import `kaixuan477/BuildTwin` into Vercel.
2. Leave **Root Directory** at the repository root and use the Next.js preset.
3. Add the following variables to both Preview and Production:
   - `NEXT_PUBLIC_SUPABASE_URL`
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY`
   - `DATABASE_URL`
   - `BUILDTWIN_INGEST_TOKEN`
   - `BUILDTWIN_INGEST_USER_ID`
   - `OAUTH_ENCRYPTION_KEY`
   - `LLM_API_KEY`
   - `LLM_BASE_URL=https://tbtk.asia/v1`
   - `LLM_MODEL=glm-5.2`
   - `LLM_TIMEOUT_MS=90000`
4. Deploy and choose one stable demo origin, such as
   `https://buildtwin-demo.vercel.app`. Avoid changing domains after Google is
   configured.
5. In **Supabase → Authentication → URL Configuration** set:
   - Site URL: `https://YOUR_VERCEL_DOMAIN`
   - Redirect URL: `https://YOUR_VERCEL_DOMAIN/auth/callback`
   - Keep `http://localhost:3000/auth/callback` as an additional local redirect.
6. Sign in to the deployment with the Supabase demo user.

`BUILDTWIN_API_URL` is a CodeBuddy-side value, not a required Vercel runtime
variable.

## 4. Configure Google OAuth

1. In Google Cloud Console, create or select a project.
2. Enable **Google Drive API** and **Google Docs API**.
3. Configure the OAuth consent screen. For the hackathon, use **External →
   Testing** and add the Google account used in the demo as a test user.
4. Create **Credentials → OAuth client ID → Web application**.
5. Add these authorized redirect URIs:
   - `https://YOUR_VERCEL_DOMAIN/api/oauth/google/callback`
   - `http://localhost:3000/api/oauth/google/callback` for local testing
6. Copy the client ID and client secret into Vercel as:
   - `GOOGLE_OAUTH_CLIENT_ID`
   - `GOOGLE_OAUTH_CLIENT_SECRET`
   - `GOOGLE_OAUTH_REDIRECT_URI=https://YOUR_VERCEL_DOMAIN/api/oauth/google/callback`
7. Redeploy Vercel after adding the variables.
8. In BuildTwin, open **Connections → Google Workspace → Connect**, approve the
   read-only Drive/Docs scopes, then click **Sync now**.

The Google callback above is separate from Supabase's `/auth/callback`.

## 5. Install and pair the CodeBuddy plugin

Create `~/.codebuddy/buildtwin.json` outside the repository:

```json
{
  "api_url": "https://YOUR_VERCEL_DOMAIN",
  "ingest_token": "THE_EXACT_BUILDTWIN_INGEST_TOKEN_FROM_VERCEL"
}
```

Then restrict it:

```bash
chmod 600 ~/.codebuddy/buildtwin.json
```

For **CodeBuddy IDE**:

1. Open **CodeBuddy Settings → Plugins**.
2. Add the local repository folder as a marketplace:
   `/Users/yusutong/Documents/CodeBuddy Hackathon/product`.
3. Install and enable `buildtwin` from `buildtwin-tools` at user or project
   scope.
4. Start a new CodeBuddy conversation after installation.

For **CodeBuddy CLI** from the repository root:

```bash
codebuddy --plugin-dir ./codebuddy-plugin
```

The pairing file works for both. The CLI can alternatively receive
`BUILDTWIN_API_URL` and `BUILDTWIN_INGEST_TOKEN` as environment variables.

## 6. Rehearse the real loop

1. BuildTwin **Connections**: connect Google and sync a small, recognizable
   product document.
2. **Agent team**: enter a bounded coding objective and click **Prepare
   CodeBuddy handoff**. Four persisted GLM calls should finish at
   `awaiting_approval`.
3. Inspect the evidence/conflict/handoff outputs, then click **Approve for
   CodeBuddy**.
4. Start a new CodeBuddy IDE conversation in the target repository. The full
   approved handoff should appear automatically exactly once. If the approval
   happened after the conversation started, use `/buildtwin:sync`.
5. Let CodeBuddy inspect, edit, and test. End the response normally. The hooks
   send bounded paths, commands, outputs, final summary, and Git metadata.
6. Return to BuildTwin. The Result Verifier and Safeguard Curator should run
   only after that captured result. A failed review must not erase the recorded
   CodeBuddy result.
7. **Safeguards**: inspect and human-promote the candidate. Start a second
   CodeBuddy task and show the promoted safeguard being injected.

That second task is the clearest proof of self-improvement: a lesson from one
verified coding session changes the context of the next session under human
control.

## Values you can provide for assisted setup

If you want Codex to wire the remaining demo configuration, provide:

- Supabase project URL
- Supabase publishable/anon key
- Supabase transaction-pooler `DATABASE_URL`
- Supabase demo user UUID
- final Vercel domain
- Google OAuth client ID and client secret

The GLM credential is already stored only in the ignored local environment
file. Any value posted in chat should still be treated as exposed and rotated
after the hackathon.
