# Product

**Vibe code without losing ownership of your product.**

## Platform

web

## Users

BuildTwin is initially for nontechnical and less-technical product builders who use AI coding tools to create real software, then need to explain, govern, and safely continue what those tools produced. Reviewers, engineering partners, and enterprise collaborators are supporting users during decisions and approvals.

## Product Purpose

Vibe coders can create software faster than they can understand, govern, or confidently explain it. BuildTwin follows a product from conversation to implementation. It listens for product intent, retrieves grounded evidence from coding sessions and enterprise systems, exposes missing or conflicting decisions, delegates approved work to specialized agents, verifies the result, and turns proven corrections into reusable safeguards.

Success means a user can answer “why is the product built this way?”, approve an appropriate next action, and prevent a previously observed failure without reconstructing context across meetings, documents, tickets, commits, and AI chats.

## Positioning

Unlike a meeting copilot, code-review agent, or passive project memory, BuildTwin maintains an explainable chain from conversation signal to evidence, decision, delegated implementation, verification, and governed learning. Its self-improvement is visible and portable: corrections become replay-tested, human-approved safeguards that can guide CodeBuddy, Codex, or Claude Code.

## Business Model

The initial customer is a solo or small-team builder who ships production software primarily through AI coding assistants and now needs to explain and govern what those tools produced to a boss, an investor, or an enterprise partner — the moment vibe coding stops being a private habit and starts needing accountability. The pricing hypothesis is a seat-based subscription priced alongside the coding-assistant subscription it sits next to, not against it, paying for itself the first time it prevents a repeated mistake or answers a governance question a team could not otherwise answer quickly. This is a hypothesis, not a validated price point: no interviews, waitlist, or usage metrics exist yet, and none should be implied or fabricated in the submission.

## Operating Context

The primary demonstration begins in a live product conversation, retrieves evidence from one coding source and one enterprise source, asks for a human decision, delegates a small change to CodeBuddy, verifies the change with an executable safeguard, and drafts follow-up actions with an audit trail. Configuration for connections, agent responsibilities, permissions, and safeguards supports this loop.

## Capabilities and Constraints

- Primary surfaces: Live Command Center, Connections, Agent Team, Safeguards, and Overlay.
- Connection permissions are explicit and separate: Read, Draft, and Act.
- Agent configuration exposes responsibility, trigger, tools, evidence requirements, and approval boundaries; model/provider controls live under Advanced.
- Real product actions require a human checkpoint and an audit event.
- Self-improvement changes versioned policy, tests, prompts, or portable skills—not model weights.
- The current build may use synthetic demonstration data, but it must label it clearly.
- Two integrations should become real for the demo; other adapters must be labeled available or simulated.
- Arbitrary system-audio capture and an always-on-top desktop window are outside the browser scaffold and remain future CodeBuddy implementation work.

## Brand Commitments

The product name is BuildTwin. The voice is direct, calm, evidence-led, and understandable to non-engineers. It must never imply autonomous changes were made when a user has not approved them. No real customer logos, usage metrics, production security claims, or benchmark results are available; the interface must not fabricate them.

## Product Principles

- Show the live value loop before configuration breadth.
- Ground every consequential answer in inspectable evidence.
- Make agent handoffs and approval boundaries visible.
- Turn failures into testable safeguards, not vague “memory.”
- Prefer one reliable end-to-end demonstration over many shallow integrations.

## Accessibility & Inclusion

The web interface should meet WCAG AA expectations, support keyboard operation and reduced motion, maintain readable contrast, and explain technical evidence in plain language for users who are not software engineers.
