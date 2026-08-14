type ChatMessage = {
  role: "system" | "user";
  content: string;
};

export type JsonObject = Record<string, unknown>;

export type LlmConfig = {
  apiKey: string;
  baseUrl: string;
  model: string;
  timeoutMs: number;
};

export type LlmJsonResult = {
  value: JsonObject;
  raw: string;
  requestId: string | null;
  model: string;
};

export class LlmConfigurationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "LlmConfigurationError";
  }
}

export class LlmProviderError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "LlmProviderError";
  }
}

export function getLlmConfig(): LlmConfig {
  const apiKey = process.env.LLM_API_KEY?.trim();
  if (!apiKey) {
    throw new LlmConfigurationError("Agent runtime is not configured. Set LLM_API_KEY in Vercel.");
  }

  const baseUrl = (process.env.LLM_BASE_URL?.trim() || "https://api.openai.com/v1").replace(/\/+$/, "");
  const model = process.env.LLM_MODEL?.trim() || "gpt-5.6-sol";
  const configuredTimeout = Number.parseInt(process.env.LLM_TIMEOUT_MS ?? "45000", 10);
  const timeoutMs = Number.isFinite(configuredTimeout)
    ? Math.min(Math.max(configuredTimeout, 5_000), 120_000)
    : 45_000;

  try {
    const parsed = new URL(baseUrl);
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") throw new Error("Unsupported protocol");
  } catch {
    throw new LlmConfigurationError("LLM_BASE_URL must be a valid HTTP(S) URL.");
  }

  return { apiKey, baseUrl, model, timeoutMs };
}

function contentText(content: unknown): string | null {
  if (typeof content === "string") return content;
  if (!Array.isArray(content)) return null;
  const parts = content.flatMap((part) => {
    if (!part || typeof part !== "object") return [];
    const value = part as { text?: unknown };
    return typeof value.text === "string" ? [value.text] : [];
  });
  return parts.length > 0 ? parts.join("") : null;
}

export function parseJsonObject(raw: string): JsonObject {
  let candidate = raw.trim();
  if (candidate.startsWith("```")) {
    candidate = candidate.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "").trim();
  }
  const firstBrace = candidate.indexOf("{");
  const lastBrace = candidate.lastIndexOf("}");
  if (firstBrace >= 0 && lastBrace > firstBrace) candidate = candidate.slice(firstBrace, lastBrace + 1);

  let parsed: unknown;
  try {
    parsed = JSON.parse(candidate);
  } catch {
    throw new LlmProviderError("The LLM returned invalid JSON, so the agent run was stopped without fabricating an output.");
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new LlmProviderError("The LLM returned an unexpected response shape, so the agent run was stopped.");
  }
  return parsed as JsonObject;
}

export async function completeJson(
  systemPrompt: string,
  input: JsonObject,
  config = getLlmConfig(),
): Promise<LlmJsonResult> {
  const messages: ChatMessage[] = [
    { role: "system", content: systemPrompt },
    { role: "user", content: JSON.stringify(input) },
  ];
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), config.timeoutMs);

  try {
    const response = await fetch(`${config.baseUrl}/chat/completions`, {
      method: "POST",
      headers: {
        authorization: `Bearer ${config.apiKey}`,
        "content-type": "application/json",
      },
      body: JSON.stringify({ model: config.model, messages }),
      signal: controller.signal,
      cache: "no-store",
    });

    if (!response.ok) {
      throw new LlmProviderError(`The LLM provider rejected the request (HTTP ${response.status}).`);
    }

    const body = (await response.json().catch(() => null)) as {
      id?: unknown;
      model?: unknown;
      choices?: Array<{ message?: { content?: unknown } }>;
    } | null;
    const raw = contentText(body?.choices?.[0]?.message?.content);
    if (!raw) throw new LlmProviderError("The LLM provider returned no assistant content.");

    return {
      value: parseJsonObject(raw),
      raw,
      requestId: typeof body?.id === "string" ? body.id : null,
      model: typeof body?.model === "string" ? body.model : config.model,
    };
  } catch (error) {
    if (error instanceof LlmProviderError) throw error;
    if (error instanceof Error && error.name === "AbortError") {
      throw new LlmProviderError(`The LLM provider did not respond within ${config.timeoutMs}ms.`);
    }
    throw new LlmProviderError("The LLM provider could not be reached.");
  } finally {
    clearTimeout(timer);
  }
}
