// Ingestion endpoint for real CodeBuddy session events, fed by hooks configured
// in product/.codebuddy/settings.json (UserPromptSubmit, PostToolUse, SessionEnd).
// This is the mechanism that turns "evidence" from fictional seed text into
// genuinely recalled vibe-coding session data — see
// See README.md for the full architecture.
//
// The exact JSON shape CodeBuddy sends per event type isn't fully documented,
// so this route is defensive: it always stores the raw payload verbatim in
// `codebuddy_events`, and only best-effort extracts a human-readable summary
// for display. Nothing is lost even if a field-name guess below is wrong.
import { getDb } from "../../../db";
import { codebuddyEvents, evidenceSources } from "../../../db/schema";

function summarize(eventType: string, payload: Record<string, unknown>): string {
  if (typeof payload.prompt === "string" && payload.prompt.trim()) {
    return payload.prompt.trim().slice(0, 280);
  }
  const toolInput = payload.tool_input as Record<string, unknown> | undefined;
  if (typeof payload.tool_name === "string") {
    const target =
      (toolInput?.file_path as string | undefined) ??
      (toolInput?.command as string | undefined) ??
      "";
    return `${payload.tool_name}${target ? `: ${target}` : ""}`;
  }
  if (typeof payload.reason === "string") {
    return `${eventType}: ${payload.reason}`;
  }
  return eventType;
}

export async function POST(request: Request) {
  try {
    const payload = (await request.json().catch(() => ({}))) as Record<string, unknown>;
    const eventType =
      (payload.hook_event_name as string | undefined) ??
      (payload.event as string | undefined) ??
      "unknown";
    const sessionId = (payload.session_id as string | undefined) ?? null;
    const summary = summarize(eventType, payload);

    const db = await getDb();
    await db.insert(codebuddyEvents).values({
      eventType,
      sessionId,
      summary,
      payloadJson: JSON.stringify(payload),
    });

    // Meaningful, user-facing events also become recallable evidence, so the
    // Live surface's evidence list can reflect a genuinely captured session
    // instead of only the fictional seed rows.
    if ((eventType === "UserPromptSubmit" || eventType === "SessionEnd") && summary) {
      await db.insert(evidenceSources).values({
        provider: "codebuddy-session",
        label: `CodeBuddy session${sessionId ? ` · ${sessionId.slice(0, 8)}` : ""}`,
        uri: `codebuddy-event:${eventType}`,
        snippet: summary,
        isStale: false,
      });
    }

    return Response.json({ ok: true });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unexpected error";
    return Response.json({ error: message }, { status: 500 });
  }
}

export async function GET() {
  try {
    const db = await getDb();
    const events = await db.select().from(codebuddyEvents);
    return Response.json({ events: events.slice(-50).reverse() });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unexpected error";
    return Response.json({ error: message }, { status: 500 });
  }
}
