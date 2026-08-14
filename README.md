# BuildTwin

**Your AI builds. BuildTwin remembers why.**

BuildTwin is the cross-context product memory and governed-improvement layer
around AI coding tools. It follows decisions across meetings, documents, and
coding sessions; explains what was built with evidence; detects contradictions;
and turns approved corrections into safeguards that guide later work.

Coding stays in CodeBuddy, Codex, Claude Code, or the builder's preferred tool.
The website is an optional control plane for connections, audit history,
approvals, and explaining the agent lifecycle—not a second IDE.

## Implemented vertical slice

- Vercel-native Next.js control plane
- Supabase email/password authentication, Postgres, and account-scoped RLS
- Google Drive/Docs and optional Atlassian OAuth retrieval
- CodeBuddy coding-session memory through an installable plugin
- persisted planning, evidence, conflict, handoff, verification, and learning
  agent traces
- human approval before any handoff becomes available to CodeBuddy
- bounded CodeBuddy edit, command, Git, result, and audit evidence
- evidence-grounded notebook Q&A and browser microphone input
- human promotion of safeguard candidates, injected into later CodeBuddy work

The honest agent lifecycle is:

```text
planner → evidence + conflict → grounded handoff → human approval
        → CodeBuddy plugin → captured result → verifier → safeguard candidate
```

Meeting system-audio capture, arbitrary enterprise adapters, and Codex/Claude
Code plugins remain explicit product work.

## Local setup

Requirements: Node.js 22+, npm, and a Supabase project.

For the full copy-paste sequence covering Supabase SQL, Vercel, Google OAuth,
CodeBuddy IDE/CLI pairing, and demo rehearsal, use
[`DEMO_SETUP.md`](DEMO_SETUP.md).

1. Copy `.env.example` to `.env.local` and fill it locally. Never commit or
   paste its secrets into chat.
2. In a fresh Supabase project, paste and run [`supabase/setup.sql`](supabase/setup.sql)
   once. It contains every migration in order.
3. Install and run:

   ```bash
   npm ci
   npm run dev
   ```

4. Create an account at `http://localhost:3000/login`. If email confirmation is
   enabled, allow `http://localhost:3000/auth/callback` in Supabase Auth.

The first authenticated visit creates an isolated synthetic demo workspace for
that user. No production customer data is fabricated.

## Supabase notes

Use the transaction-pooler connection string on Vercel, keep `sslmode=require`,
and never expose `DATABASE_URL` through a `NEXT_PUBLIC_` variable. The migrations
link records to `auth.users`, add account indexes, enable RLS, install owner-only
policies, and remove anonymous table access. Server queries also scope by the
verified user ID as defense in depth.

## Deploy to Vercel

1. Import `kaixuan477/BuildTwin` and use the repository root.
2. Add all relevant variables from `.env.example` to Preview and Production.
3. Deploy. Vercel detects Next.js; `vercel.json` pins `npm ci` and
   `npm run build`.
4. In Supabase Auth → URL Configuration, set the production Site URL and add
   `https://YOUR_DOMAIN/auth/callback`.
5. Create the demo account and set its Supabase Auth UUID as
   `BUILDTWIN_INGEST_USER_ID` in Vercel.

The build succeeds without runtime secrets, but authentication, agents, OAuth,
and CodeBuddy ingestion require their respective variables.

## CodeBuddy plugin

[`codebuddy-plugin/`](codebuddy-plugin/) is the everyday integration. Session
and prompt hooks automatically inject relevant product memory, promoted
safeguards, and approved handoffs. Edit, command, failure, and Stop hooks return
bounded evidence. The plugin fails open, so CodeBuddy continues if BuildTwin is
offline.

For local development:

```bash
codebuddy --plugin-dir ./codebuddy-plugin
```

The plugin works in both CodeBuddy CLI and CodeBuddy IDE. Pair it once in
`~/.codebuddy/buildtwin.json` with the Vercel deployment URL and the same token
as `BUILDTWIN_INGEST_TOKEN`. The IDE can install this repository as a local
marketplace from CodeBuddy Settings → Plugins. Approve a handoff in BuildTwin,
then use CodeBuddy normally. The next session or prompt pulls it automatically;
`/buildtwin:sync` is the manual fallback. See
[`codebuddy-plugin/README.md`](codebuddy-plugin/README.md) for the exact file.

For distribution, the repository includes a CodeBuddy marketplace at
`.codebuddy-plugin/marketplace.json`.

## Scripts

- `npm run dev` — local Next.js development
- `npm run build` — Vercel-compatible production build
- `npm start` — run the production build
- `npm run lint` — ESLint
- `npm run typecheck` — TypeScript verification
- `npm test` — configuration and authorization tests
- `npm run db:generate` — generate Drizzle Postgres migrations

## Architecture

```text
Meeting client / Google Workspace / coding-tool hooks
        │ OAuth + signed ingestion
        ▼
Vercel Next.js control plane
        ├── Supabase Auth session
        ├── persisted agent lifecycle
        └── Drizzle → Supabase transaction pooler
                         │
                         ▼
                 Supabase Postgres
                 memory + approved handoffs + audit
                         ▲
                         │ automatic context + bounded hook evidence
                   CodeBuddy plugin
                         │ normal CodeBuddy session
                         ▼
                  Selected local repository
```
