import { timingSafeEqual } from "node:crypto";
import { desc, eq } from "drizzle-orm";
import { getDb } from "../../../db";
import { codebuddyEvents, evidenceSources } from "../../../db/schema";
import { apiError, requireApiUser } from "../../../lib/auth";

function sameSecret(actual: string, expected: string) {
  const actualBuffer = Buffer.from(actual);
  const expectedBuffer = Buffer.from(expected);
  return actualBuffer.length === expectedBuffer.length && timingSafeEqual(actualBuffer, expectedBuffer);
}

function summarize(eventType: string, payload: Record<string, unknown>) {
  if (typeof payload.prompt === "string" && payload.prompt.trim()) return payload.prompt.trim().slice(0, 280);
  const toolInput = payload.tool_input as Record<string, unknown> | undefined;
  if (typeof payload.tool_name === "string") {
    const target = (toolInput?.file_path as string | undefined) ?? (toolInput?.command as string | undefined) ?? "";
    return `${payload.tool_name}${target ? `: ${target}` : ""}`;
  }
  if (typeof payload.reason === "string") return `${eventType}: ${payload.reason}`;
  return eventType;
}

export async function POST(request: Request) {
  const expectedToken = process.env.BUILDTWIN_INGEST_TOKEN;
  const userId = process.env.BUILDTWIN_INGEST_USER_ID;
  const authorization = request.headers.get("authorization") ?? "";
  const actualToken = authorization.startsWith("Bearer ") ? authorization.slice(7) : "";
  if (!expectedToken || !userId || !actualToken || !sameSecret(actualToken, expectedToken)) {
    return Response.json({ error: "Invalid ingestion credentials" }, { status: 401 });
  }

  try {
    const payload = (await request.json().catch(() => ({}))) as Record<string, unknown>;
    const eventType = (payload.hook_event_name as string | undefined) ?? (payload.event as string | undefined) ?? "unknown";
    const sessionId = (payload.session_id as string | undefined) ?? null;
    const summary = summarize(eventType, payload);
    const db = getDb();

    await db.transaction(async (tx) => {
      await tx.insert(codebuddyEvents).values({ userId, eventType, sessionId, summary, payloadJson: payload });
      if ((eventType === "UserPromptSubmit" || eventType === "SessionEnd") && summary) {
        await tx.insert(evidenceSources).values({
          userId,
          provider: "codebuddy-session",
          label: `CodeBuddy session${sessionId ? ` · ${sessionId.slice(0, 8)}` : ""}`,
          uri: `codebuddy-event:${eventType}`,
          snippet: summary,
          isStale: false,
        });
      }
    });
    return Response.json({ ok: true });
  } catch (error) {
    return apiError(error);
  }
}

export async function GET() {
  const auth = await requireApiUser();
  if (!auth.user) return auth.response;
  try {
    const events = await getDb().select().from(codebuddyEvents)
      .where(eq(codebuddyEvents.userId, auth.user.id))
      .orderBy(desc(codebuddyEvents.createdAt))
      .limit(50);
    return Response.json({ events });
  } catch (error) {
    return apiError(error);
  }
}
