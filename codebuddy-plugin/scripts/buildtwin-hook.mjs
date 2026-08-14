#!/usr/bin/env node
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

function pairingConfig() {
  const configPath = process.env.BUILDTWIN_CONFIG_PATH || join(homedir(), ".codebuddy", "buildtwin.json");
  try {
    const parsed = JSON.parse(readFileSync(configPath, "utf8"));
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return {};
  }
}

const pairing = pairingConfig();
const apiUrl = (
  process.env.CODEBUDDY_PLUGIN_OPTION_API_URL
  || process.env.BUILDTWIN_API_URL
  || pairing.api_url
  || pairing.apiUrl
  || ""
).replace(/\/+$/, "");
const token = process.env.CODEBUDDY_PLUGIN_OPTION_INGEST_TOKEN
  || process.env.BUILDTWIN_INGEST_TOKEN
  || pairing.ingest_token
  || pairing.ingestToken
  || "";
const contextOnly = process.argv.includes("--context");

function clip(value, max) {
  if (typeof value !== "string") return "";
  return value.trim().slice(0, max);
}

function readInput() {
  try {
    return JSON.parse(readFileSync(0, "utf8")) ?? {};
  } catch {
    return {};
  }
}

function git(args, cwd) {
  try {
    return clip(execFileSync("git", args, { cwd, encoding: "utf8", timeout: 3000, maxBuffer: 512 * 1024 }), 12_000);
  } catch {
    return "";
  }
}

function sanitizedToolPayload(payload) {
  const input = payload.tool_input && typeof payload.tool_input === "object" && !Array.isArray(payload.tool_input)
    ? payload.tool_input : {};
  const response = payload.tool_response && typeof payload.tool_response === "object" && !Array.isArray(payload.tool_response)
    ? payload.tool_response : {};
  const toolName = clip(payload.tool_name, 160);
  const filePath = clip(input.file_path, 2_000) || clip(input.path, 2_000) || clip(input.notebook_path, 2_000);
  const command = /^(Bash|PowerShell)$/i.test(toolName) ? clip(input.command, 2_000) : "";
  return {
    session_id: clip(payload.session_id, 200),
    cwd: clip(payload.cwd, 2_000),
    permission_mode: clip(payload.permission_mode, 100),
    hook_event_name: clip(payload.hook_event_name, 100),
    tool_name: toolName,
    tool_input: { ...(filePath ? { file_path: filePath } : {}), ...(command ? { command } : {}) },
    tool_response: {
      success: response.success === true,
      filePath: clip(response.filePath, 2_000),
      preview: clip(response.stdout, 2_000) || clip(response.output, 2_000) || clip(response.content, 2_000),
    },
  };
}

function safePayload(payload) {
  if (/^PostToolUse(?:Failure)?$/.test(payload.hook_event_name)) return sanitizedToolPayload(payload);
  return payload;
}

function stopEvidence(payload) {
  if (payload.hook_event_name !== "Stop") return payload;
  const cwd = clip(payload.cwd, 2_000) || process.cwd();
  let resultSummary = "";
  const transcriptPath = clip(payload.transcript_path, 4_000);
  if (transcriptPath) {
    try {
      const tail = execFileSync("tail", ["-n", "40", transcriptPath], { encoding: "utf8", timeout: 3000, maxBuffer: 512 * 1024 });
      const assistantText = tail.split("\n").flatMap((line) => {
        try {
          const entry = JSON.parse(line);
          const message = entry?.message ?? entry;
          if (message?.role !== "assistant" || !Array.isArray(message.content)) return [];
          return message.content.flatMap((block) => block?.type === "text" && typeof block.text === "string" ? [block.text] : []);
        } catch {
          return [];
        }
      });
      resultSummary = clip(assistantText.at(-1), 12_000);
    } catch {}
  }
  return {
    ...payload,
    buildtwin_summary: resultSummary || "CodeBuddy stopped normally; inspect captured tool and Git evidence for the outcome.",
    buildtwin_git: {
      status: git(["status", "--short"], cwd),
      diffStat: git(["diff", "--stat"], cwd),
      diffSummary: git(["diff", "--summary"], cwd),
      head: git(["log", "-1", "--oneline"], cwd),
    },
  };
}

const payload = stopEvidence(safePayload(readInput()));
if (!apiUrl || !token) {
  process.stderr.write("BuildTwin plugin is not paired. Configure api_url and ingest_token in CodeBuddy plugin settings.\n");
  process.exit(0);
}

try {
  const response = await fetch(`${apiUrl}/api/codebuddy-events`, {
    method: "POST",
    headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(7_000),
  });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  const result = await response.json().catch(() => ({}));
  if (contextOnly) {
    process.stdout.write(typeof result.context === "string" ? result.context : "No approved BuildTwin work is waiting.");
  } else if (result && typeof result === "object") {
    process.stdout.write(JSON.stringify(result));
  }
} catch (error) {
  process.stderr.write(`BuildTwin is temporarily unavailable (${error instanceof Error ? error.message : "connection error"}). CodeBuddy can continue without it.\n`);
  process.exit(0);
}
