# BuildTwin teammate handoff

Branch: `codex/vercel-supabase-auth`

BuildTwin is the self-improving product memory around AI coding tools. It
remembers decisions across meetings, documents, and coding sessions; explains
what was built with evidence; detects contradictions; hands approved work to the
builder's existing coding tool; and turns verified corrections into reusable,
human-governed safeguards.

The website is the optional control plane and judge-facing proof surface—not a
second IDE. Everyday CodeBuddy use is handled by an installable plugin.

## Implemented

### Control plane and memory

- Vercel-native Next.js 16 application.
- Supabase SSR email/password authentication, Postgres, user scoping, and RLS.
- Persisted evidence, decisions, orchestration steps, CodeBuddy events, approved
  handoffs, policies, and audit records.
- Evidence-grounded notebook Q&A with stored-source citation filtering,
  conflict reporting, suggested next prompts, and browser microphone input.

### Connections

- Google OAuth with PKCE/state protection, encrypted access/refresh tokens,
  refresh handling, Drive listing, and Google Docs plaintext extraction.
- Atlassian Jira/Confluence OAuth is implemented but optional for the demo.
- Manual bounded sync writes deduplicated evidence into the user's notebook.

### Honest two-phase agent lifecycle

1. Planner creates a bounded plan.
2. Evidence scout and conflict analyst run in parallel.
3. Handoff agent creates `codebuddy.handoff.v1` without claiming execution.
4. The run stops at `awaiting_approval`.
5. A human approves before the handoff becomes available to CodeBuddy.
6. CodeBuddy works in its normal UI and the plugin returns bounded evidence.
7. Result verifier evaluates the approved criteria against captured evidence.
8. Safeguard curator learns only from the real result and verifier output.
9. A candidate policy is persisted only when a defensible lesson exists; a
   human must still promote it.

Every model step stores role, input/output JSON, model, request ID, status,
errors, and timestamps. If post-result review fails, the real CodeBuddy result
remains recorded and the orchestration run becomes `review_failed`.

### CodeBuddy integration—no SDK runner

`codebuddy-plugin/` is a real CodeBuddy plugin:

- `SessionStart` and `UserPromptSubmit` automatically retrieve relevant memory,
  promoted safeguards, and newly approved handoffs.
- edit hooks strip edit contents and return paths only;
- shell hooks retain bounded commands and result previews;
- Stop captures the latest assistant summary plus bounded Git status/diff data;
- `/buildtwin:sync` is a manual fallback when approval occurs after context was
  already injected;
- the integration fails open when BuildTwin is unavailable.

The repository also contains `.codebuddy-plugin/marketplace.json` for later
marketplace distribution. There is no CodeBuddy Agent SDK dependency and no
local BuildTwin runner.

## Demo wiring checklist

1. Apply all SQL migrations in `supabase/migrations` in filename order.
2. Configure Supabase URL, anon/publishable key, and transaction-pooler
   `DATABASE_URL`.
3. Create the demo account and set its Auth UUID as
   `BUILDTWIN_INGEST_USER_ID`.
4. Configure the OpenAI-compatible LLM variables. The current provider exposes
   `glm-5.2` through `https://tbtk.asia/v1`.
5. Generate separate ingestion and OAuth-encryption secrets.
6. Deploy to Vercel and update Supabase Auth URLs.
7. Create a Google OAuth web client, enable Drive/Docs APIs, and configure the
   exact Vercel callback URL.
8. Start CodeBuddy with `codebuddy --plugin-dir ./codebuddy-plugin`, then pair
   both CLI and IDE through `~/.codebuddy/buildtwin.json`. For the IDE, add the
   repository root as a local marketplace in CodeBuddy Settings → Plugins.
9. Rehearse a small change: retrieve product memory, approve a handoff, let the
   CodeBuddy plugin pull it, edit/test in CodeBuddy, inspect the returned result,
   and promote a narrow safeguard.

The complete copy-paste setup sequence is in `DEMO_SETUP.md`; the one-shot SQL
for a fresh project is `supabase/setup.sql`.

Never commit `.env.local` or send secrets through chat.

## Intentionally partial

- Post-result verification is grounded in captured hooks, Git metadata, and the
  CodeBuddy summary; it does not independently open the repository or rerun
  tests on Vercel.
- Arbitrary natural-language safeguards are injected as governed context, not
  compiled into general executable permission rules.
- The Safeguards screen also contains a deterministic prepared replay scenario;
  a general replay generator is not implemented.
- Agent editor fields and Read/Draft/Act connection toggles are UI state, not
  persisted runtime configuration.
- Planning agents execute synchronously in a request rather than a durable queue.
- Connector sync is manual and bounded; there are no webhooks, schedules,
  embeddings, permission mirroring, or deletion propagation.
- Browser speech recognition captures microphone audio only. Arbitrary system
  audio requires a consent-aware desktop companion.
- The small global companion overlay still has prepared display content; the
  full Overlay page is the real notebook interaction surface.

## Best remaining hackathon improvements

1. Rehearse and polish the complete real CodeBuddy plugin loop.
2. Demonstrate that a promoted safeguard is automatically present on a second
   CodeBuddy task and changes the outcome.
3. Replace the remaining prepared global-overlay copy with live notebook state.
4. Add GitHub commit URLs so results can cite source documents, CodeBuddy
   activity, and the final commit.
5. Show plugin paired/offline/last-seen status clearly in the Connections page.

## Post-hackathon product work

- Always-on-top meeting overlay with consent-aware system-audio capture.
- Slack, Teams, Zoom, GitHub, Notion, Linear, Codex, and Claude Code adapters.
- Semantic/hybrid search, chunking, freshness/version tracking, deletion
  propagation, and prompt-injection defenses.
- Organisations, invitations, RBAC, SAML/SCIM, service accounts, billing,
  retention, audit export, KMS-backed tenant keys, and enterprise operations.

## Demo positioning

**CodeBuddy builds the product. BuildTwin remembers why it was built that way,
explains it with evidence, and makes future AI work respect what the team
learned.**
