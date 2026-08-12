# BuildTwin teammate handoff

Branch: `codex/vercel-supabase-auth`

This branch turns the original UI scaffold into a Vercel-native control plane
with real authentication, enterprise retrieval, grounded agents, and a local
CodeBuddy execution bridge. It is designed for the hackathon vertical slice:

> Ask about what was built → retrieve cited product memory → resolve conflicts
> → approve a grounded handoff → CodeBuddy edits/tests locally → record the
> result → promote a safeguard → inject it into the next run.

## Implemented and validated

### Vercel and Supabase foundation

- Replaced the Cloudflare/vinext/D1 runtime with Next.js 16 for Vercel.
- Added Supabase SSR email/password authentication and protected routes.
- Migrated storage to Supabase Postgres through Drizzle.
- Scoped server queries by authenticated `user_id` and added RLS policies.
- Added an isolated synthetic workspace on each user's first authenticated visit.
- Added four additive SQL migrations under `supabase/migrations`.

### Enterprise evidence connections

- Google OAuth with encrypted access/refresh tokens, PKCE/state protection,
  refresh handling, Drive listing, and Google Docs plaintext extraction.
- Atlassian OAuth covering both Jira and Confluence, accessible-resource
  discovery, refresh-token rotation, bounded Jira issue and Confluence page
  retrieval.
- Manual sync writes deduplicated evidence into the user's notebook.
- Disconnect revokes Google access where possible and marks imported evidence
  stale.

### CodeBuddy memory and execution

- `.codebuddy/settings.json` sends signed `UserPromptSubmit`, `PostToolUse`, and
  `SessionEnd` events to BuildTwin.
- CodeBuddy event ingestion persists coding-session evidence.
- Added the official `@tencent-ai/agent-sdk` and verified an authenticated
  no-tools SDK call against CodeBuddy CLI v2.134.0.
- Added a local runner at `scripts/codebuddy-runner.mjs`.
- The website creates only human-approved coding jobs.
- The runner claims jobs, confines work to one configured repository, injects
  promoted safeguards, blocks known destructive/network shell operations,
  invokes CodeBuddy, and streams session/tool/result events back to BuildTwin.
- Completed runs become evidence for future notebook questions.

### Grounded agents and notebook assistant

- Six persisted LLM calls: planner, evidence scout, conflict analyst, CodeBuddy
  handoff builder, handoff verifier, and safeguard curator.
- Evidence scout and conflict analyst execute in parallel.
- Each step persists role, input/output JSON, model, request ID, status, errors,
  and timestamps.
- Handoffs use `codebuddy.handoff.v1` and cannot falsely claim code/tests/deploys.
- Safeguard proposals are persisted as policy candidates.
- The Overlay page supports typed questions and browser speech recognition,
  retrieves account-scoped evidence/decisions/jobs/policies, returns a grounded
  answer, filters citations to real stored sources, identifies conflicts, and
  drafts a copyable next prompt.
- Computer audio is explicitly shown as unavailable instead of simulated.

### UI and verification

- Added login, live connection state, real sync controls, persisted agent runs,
  a human CodeBuddy execution gate, and a polling live execution ledger.
- Added responsive/error/empty/loading states for the new surfaces.
- Production checks currently pass:
  - 8 Node tests
  - ESLint
  - TypeScript
  - Next.js production build
  - Impeccable UI detector
  - `npm audit --omit=dev`: zero known production vulnerabilities

## Must be wired before the live demo

1. Create or select the real Supabase project.
2. Apply all four migrations in filename order.
3. Configure the Supabase URL, anon key, and transaction-pooler `DATABASE_URL`.
4. Create the demo account and use its Supabase Auth UUID for the ingestion and
   runner owner variables.
5. Configure an OpenAI-compatible LLM using `LLM_API_KEY`, `LLM_BASE_URL`, and
   `LLM_MODEL`.
6. Create Google and Atlassian OAuth applications with the exact deployed
   callback URLs and add their credentials to Vercel.
7. Generate separate ingestion, runner, and OAuth-encryption secrets.
8. Deploy the branch to Vercel and update `BUILDTWIN_API_URL`.
9. Set `BUILDTWIN_PROJECT_PATH` locally to a safe demo repository and run
   `npm run runner:codebuddy`.
10. Rehearse one full path with real source documents and an intentionally
    small, testable CodeBuddy code change.

The complete environment checklist is in `.env.example`; do not send secrets
through chat or commit `.env.local`.

## Partially implemented or intentionally scoped

- The six-call verifier currently checks the handoff before execution. The
  strongest final architecture should run result verification after CodeBuddy
  completes, then ask the safeguard curator to learn from the real outcome.
- Promoted safeguards are injected into later CodeBuddy prompts and several
  runner boundaries are enforced in code, but arbitrary natural-language rules
  are not yet compiled into executable permission hooks or replay tests.
- The Safeguards screen's tenant-access replay is a real deterministic test but
  remains a prepared scenario rather than a general generated replay engine.
- Agent editor fields and Connection Read/Draft/Act toggles are currently UI
  state; they are not persisted or enforced by the runtime.
- Planning agents execute synchronously in a web request rather than through a
  durable background-worker queue.
- Connector sync is manual and bounded; there are no webhooks, schedules,
  embeddings, semantic ranking, or document-level permission mirroring yet.
- The small global companion overlay still contains prepared display content;
  the full Overlay page is the real microphone/notebook interaction surface.

## Features still to implement

### Best hackathon improvements

1. Move verification and safeguard generation after the real CodeBuddy result.
2. Demonstrate a before/after safeguard replay where the second CodeBuddy run
   is visibly corrected or blocked.
3. Replace the remaining prepared global-overlay copy with the real notebook
   response state.
4. Add GitHub commit/diff evidence so a result can cite source documents,
   CodeBuddy activity, and the actual commit.
5. Add runner heartbeat, cancellation, and a clear online/offline indicator.

### Post-hackathon product work

- Package the runner as an installable CLI/desktop companion with pairing,
  auto-update, secure device credentials, recovery, and worktree isolation.
- Implement always-on-top desktop overlay and consent-aware system-audio
  capture. A website alone cannot capture arbitrary Mac audio reliably.
- Add Slack/Teams/Zoom, GitHub, Notion, Linear, Codex, and Claude Code adapters.
- Add semantic/hybrid search, document chunking, freshness/version tracking,
  deletion propagation, and prompt-injection defenses.
- Add organisations, invitations, RBAC, SAML/SCIM, MFA policies, service
  accounts, billing, retention, audit export, KMS-backed tenant keys, and the
  operational/security controls required for enterprise use.

## Recommended demo narrative

Use BuildTwin as the cross-tool product notebook and governed handoff layer,
not as a replacement for CodeBuddy:

1. Ask a product-history question through the Overlay page.
2. Show real CodeBuddy and enterprise evidence with a stale/conflicting source.
3. Approve the generated implementation prompt.
4. Show the local CodeBuddy runner actually editing and testing the repository.
5. Inspect the streamed tool evidence and result saved into the notebook.
6. Promote a narrow safeguard and show it injected into a later run.

Positioning: **CodeBuddy builds the product. BuildTwin remembers why it was
built that way, explains it with evidence, and makes future AI work respect what
the team learned.**
