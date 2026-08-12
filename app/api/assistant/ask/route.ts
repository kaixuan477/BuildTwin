import { desc, eq } from "drizzle-orm";
import { getDb } from "../../../../db";
import { auditEvents, codingJobs, decisions, evidenceSources, policies } from "../../../../db/schema";
import { apiError, requireApiUser } from "../../../../lib/auth";
import { completeJson, LlmConfigurationError } from "../../../../lib/llm";

const ASSISTANT_PROMPT = `You are BuildTwin, an evidence-grounded product notebook used during live conversations. Return JSON only.
Answer the question in direct, plain language for a non-technical product builder. Use only the supplied evidence, decisions, coding runs, and safeguards. Distinguish verified facts from gaps. If sources conflict, say so. Never claim code changed or tests passed unless a supplied coding run says that explicitly.
Also draft one concise, context-rich prompt that the user could approve and send to a coding assistant if action is appropriate. If no coding action is needed, use an empty string.
Schema: {"answer":"string","suggestedPrompt":"string","citations":[{"sourceId":"string","reason":"string"}],"conflicts":["string"],"confidence":"high|medium|low"}. Use only sourceId values present in evidence.`;

export async function POST(request: Request) {
  const auth = await requireApiUser();
  if (!auth.user) return auth.response;
  try {
    const body = (await request.json().catch(() => null)) as { question?: unknown } | null;
    const question = typeof body?.question === "string" ? body.question.trim() : "";
    if (!question) return Response.json({ error: "Ask a product question first." }, { status: 400 });
    if (question.length > 4_000) return Response.json({ error: "Keep the question under 4,000 characters." }, { status: 400 });

    const db = getDb();
    const [evidenceRows, decisionRows, jobRows, policyRows] = await Promise.all([
      db.select().from(evidenceSources).where(eq(evidenceSources.userId, auth.user.id)).orderBy(desc(evidenceSources.createdAt)).limit(30),
      db.select().from(decisions).where(eq(decisions.userId, auth.user.id)).orderBy(desc(decisions.createdAt)).limit(10),
      db.select().from(codingJobs).where(eq(codingJobs.userId, auth.user.id)).orderBy(desc(codingJobs.createdAt)).limit(8),
      db.select().from(policies).where(eq(policies.userId, auth.user.id)).orderBy(desc(policies.createdAt)).limit(12),
    ]);
    const evidence = evidenceRows.map((item) => ({
      sourceId: String(item.id), provider: item.provider, label: item.label,
      snippet: item.snippet, uri: item.uri, stale: item.isStale,
    }));
    const raw = await completeJson(ASSISTANT_PROMPT, {
      question,
      evidence,
      decisions: decisionRows.map((item) => ({
        question: item.question, summary: item.summary, chosenOption: item.chosenOption, decidedAt: item.decidedAt,
      })),
      codingRuns: jobRows.map((item) => ({
        id: item.id, objective: item.objective, status: item.status, result: item.resultSummary, error: item.error,
      })),
      safeguards: policyRows.map((item) => ({
        version: item.version, title: item.title, rule: item.ruleText, status: item.status,
      })),
    });
    const allowed = new Map(evidenceRows.map((item) => [String(item.id), item]));
    const requestedCitations = Array.isArray(raw.value.citations) ? raw.value.citations : [];
    const citations = requestedCitations.flatMap((citation) => {
      if (!citation || typeof citation !== "object") return [];
      const item = citation as { sourceId?: unknown; reason?: unknown };
      const source = typeof item.sourceId === "string" ? allowed.get(item.sourceId) : undefined;
      if (!source) return [];
      return [{
        id: source.id,
        provider: source.provider,
        label: source.label,
        uri: source.uri,
        snippet: source.snippet,
        isStale: source.isStale,
        reason: typeof item.reason === "string" ? item.reason.slice(0, 500) : "Supports the answer",
      }];
    });
    const answer = typeof raw.value.answer === "string" ? raw.value.answer.trim().slice(0, 8_000) : "";
    if (!answer) return Response.json({ error: "The notebook returned no grounded answer." }, { status: 502 });
    const suggestedPrompt = typeof raw.value.suggestedPrompt === "string" ? raw.value.suggestedPrompt.trim().slice(0, 8_000) : "";
    const conflicts = Array.isArray(raw.value.conflicts)
      ? raw.value.conflicts.filter((item): item is string => typeof item === "string").slice(0, 8)
      : [];
    await db.insert(auditEvents).values({
      userId: auth.user.id,
      actor: `assistant:${raw.model}`,
      action: "notebook.answer.generated",
      target: `evidence:${citations.map((item) => item.id).join(",") || "none"}`,
      detail: question.slice(0, 1_000),
    });
    return Response.json({
      answer, suggestedPrompt, citations, conflicts,
      confidence: ["high", "medium", "low"].includes(String(raw.value.confidence)) ? raw.value.confidence : "low",
      model: raw.model,
    });
  } catch (error) {
    if (error instanceof LlmConfigurationError) return Response.json({ error: error.message }, { status: 503 });
    return apiError(error);
  }
}
