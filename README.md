# BuildTwin

**Vibe code without losing ownership of your product.**

BuildTwin is an explainable agent operating system for people who build software
with AI coding assistants. It follows a product from conversation to
implementation: it listens for product intent, retrieves grounded evidence from
coding sessions and enterprise systems, exposes missing or conflicting
decisions, delegates approved work to specialized agents, verifies the result,
and turns proven corrections into reusable, versioned safeguards.

See [PRODUCT.md](PRODUCT.md) for the full product spec, positioning, and
business model.

## Surfaces

- **Live** — the command center. Evidence lines up, a human resolves the
  decision, an agent run is cued, and a verification safeguard is applied —
  all backed by real persisted data.
- **Connections** — permission-scoped integrations (Read / Draft / Act) for
  the systems BuildTwin can read evidence from and act on.
- **Agent Team** — responsibilities, triggers, tools, and approval boundaries
  for each configured agent.
- **Safeguards** — the controlled learning lifecycle: a correction becomes a
  candidate rule, is shadow-evaluated against real test cases, and is
  promoted only by a human.
- **Overlay** — a live-meeting assistant that surfaces grounded answers and
  citations during a conversation.

## Tech stack

- [vinext](https://github.com/cloudflare/vinext) (Next.js App Router shape on
  Cloudflare Workers) + React 19 + TypeScript
- Cloudflare Workers + D1 (SQLite) via [Drizzle ORM](https://orm.drizzle.team/)
- Vite + `@cloudflare/vite-plugin` + Wrangler
- Tailwind CSS v4

## Getting started

Requires Node.js `>=22.13.0`.

```bash
npm install
npm run dev
```

Seed the local D1 database with example evidence, decisions, and a safeguard
candidate:

```bash
curl -X POST http://localhost:3000/api/dev/seed
```

Then open `http://localhost:3000`.

## Scripts

- `npm run dev` — start the local dev server
- `npm run build` — production build
- `npm start` — run the production build locally
- `npm test` — build, then run the test suite (`node --test`)
- `npm run lint` — ESLint
- `npm run db:generate` — generate a Drizzle migration after a schema change

## Data model

Six tables back the real loop end to end: `evidence_sources`, `decisions`,
`agent_runs`, `policies`, `audit_events`, and `codebuddy_events` (see
[db/schema.ts](db/schema.ts)). CodeBuddy session activity is ingested via
project hooks configured in [.codebuddy/settings.json](.codebuddy/settings.json).

## Design system

See [design-system/buildtwin/MASTER.md](design-system/buildtwin/MASTER.md) for
the color, typography, and layout language, and [screenshots/](screenshots/)
for the current visual state of the Live surface on desktop and mobile.

