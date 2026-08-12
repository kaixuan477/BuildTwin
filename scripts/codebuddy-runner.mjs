#!/usr/bin/env node
import { hostname } from "node:os";
import { isAbsolute, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { query } from "@tencent-ai/agent-sdk";

const apiUrl = (process.env.BUILDTWIN_API_URL || "http://localhost:3000").replace(/\/+$/, "");
const runnerToken = process.env.BUILDTWIN_RUNNER_TOKEN?.trim();
const projectPath = resolve(process.env.BUILDTWIN_PROJECT_PATH || process.cwd());
const runnerId = (process.env.BUILDTWIN_RUNNER_ID || `${hostname()}:${projectPath.split("/").pop()}`).slice(0, 120);
const pollMs = Math.min(Math.max(Number(process.env.BUILDTWIN_RUNNER_POLL_MS || 3000), 1000), 30000);
const once = process.argv.includes("--once");
const bundledCodeBuddyPath = fileURLToPath(new URL("../node_modules/@tencent-ai/agent-sdk/cli/bin/codebuddy", import.meta.url));

if (!runnerToken) throw new Error("Set BUILDTWIN_RUNNER_TOKEN before starting the local runner.");
if (!isAbsolute(projectPath)) throw new Error("BUILDTWIN_PROJECT_PATH must resolve to an absolute path.");

const headers = { authorization: `Bearer ${runnerToken}`, "content-type": "application/json" };
const delay = (ms) => new Promise((done) => setTimeout(done, ms));

async function api(path, body) {
  const response = await fetch(`${apiUrl}${path}`, {
    method: "POST",
    headers,
    body: JSON.stringify(body ?? {}),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(typeof data.error === "string" ? data.error : `BuildTwin API rejected ${path} (${response.status}).`);
  return data;
}

function clip(value, max = 1800) {
  return typeof value === "string" ? value.replace(/\s+/g, " ").trim().slice(0, max) : "";
}

function targetFromInput(input) {
  for (const key of ["file_path", "path", "command", "pattern", "query"]) {
    if (typeof input?.[key] === "string") return clip(input[key], 500);
  }
  return "";
}

function isInsideProject(candidate) {
  if (typeof candidate !== "string" || !candidate.trim()) return true;
  const absolute = resolve(projectPath, candidate);
  const pathFromRoot = relative(projectPath, absolute);
  return pathFromRoot === "" || (!pathFromRoot.startsWith("..") && !isAbsolute(pathFromRoot));
}

const dangerousCommand = /(^|\s)(sudo|su\s|rm\s+-[^\n]*r|mkfs|shutdown|reboot|chmod\s+777|chown\s+-R|git\s+reset\s+--hard|git\s+clean\s+-f|curl|wget|ssh|scp|rsync)(\s|$)/i;
const parentTraversal = /(^|[\s;|&])(?:cd\s+)?\.\.(?:\/|\s|$)/;
const absolutePathToken = /(?:^|[\s='"])(\/(?:[^\s'";|&])+)/g;

function shellEscapesProject(command) {
  if (parentTraversal.test(command)) return true;
  for (const match of command.matchAll(absolutePathToken)) {
    const candidate = match[1];
    if (candidate && !isInsideProject(candidate)) return true;
  }
  return false;
}

async function permissionGuard(toolName, input) {
  const fileCandidate = input?.file_path ?? input?.path;
  if (typeof fileCandidate === "string" && !isInsideProject(fileCandidate)) {
    return { behavior: "deny", message: "BuildTwin safeguard: file access must remain inside the approved repository." };
  }
  if (/^(Bash|PowerShell)$/i.test(toolName)) {
    const command = typeof input.command === "string" ? input.command : "";
    if (dangerousCommand.test(command)) {
      return { behavior: "deny", message: "BuildTwin safeguard: destructive or privileged shell commands are blocked." };
    }
    if (shellEscapesProject(command)) {
      return { behavior: "deny", message: "BuildTwin safeguard: shell commands must remain inside the approved repository and cannot use network transfer tools." };
    }
  }
  if (toolName === "AskUserQuestion") {
    return { behavior: "deny", message: "The approved job must stop rather than guess when additional human input is required." };
  }
  return { behavior: "allow", updatedInput: input };
}

function policyText(snapshot) {
  if (!Array.isArray(snapshot) || snapshot.length === 0) return "No promoted BuildTwin safeguards exist yet.";
  return snapshot.map((item, index) => {
    const title = clip(item?.title, 180) || `Safeguard ${index + 1}`;
    const version = clip(item?.version, 40);
    const rule = clip(item?.rule, 1600);
    return `${index + 1}. ${title}${version ? ` (${version})` : ""}: ${rule}`;
  }).join("\n");
}

function jobPrompt(job) {
  return `You are the CodeBuddy execution worker for a human-approved BuildTwin job.

Work only inside the current repository. Inspect the repository before editing. Implement the smallest change that satisfies the approved handoff, run relevant tests, and report exactly what changed and what remains unresolved. Do not deploy, publish, push, delete broad data, or access paths outside this repository. If the task is ambiguous or unsafe, stop and explain instead of guessing.

APPROVED OBJECTIVE:
${job.objective}

VERIFIED HANDOFF (JSON):
${JSON.stringify(job.handoffJson ?? {}, null, 2)}

PROMOTED BUILDTWIN SAFEGUARDS:
${policyText(job.policySnapshotJson)}

Finish with a concise summary containing: files changed, tests run with outcomes, safeguard effects, and unresolved risks.`;
}

async function emit(jobId, eventType, label, payload = {}, sessionId = "") {
  await api(`/api/runner/jobs/${jobId}/events`, { eventType, label: clip(label, 500), payload, sessionId });
}

async function execute(job) {
  const touchedFiles = new Set();
  const testCommands = new Set();
  let sessionId = "";
  let finalSummary = "";
  let resultMetadata = {};
  await emit(job.id, "runner.started", `Runner ${runnerId} started CodeBuddy`, { runnerId, projectName: projectPath.split("/").pop() });
  await emit(job.id, "runner.safeguards", `${job.policySnapshotJson?.length ?? 0} promoted safeguards injected`, {
    count: job.policySnapshotJson?.length ?? 0,
    safeguards: (job.policySnapshotJson ?? []).map((item) => ({ title: clip(item.title, 180), version: clip(item.version, 40) })),
  });

  const run = query({
    prompt: jobPrompt(job),
    options: {
      cwd: projectPath,
      pathToCodebuddyCode: process.env.CODEBUDDY_CODE_PATH || bundledCodeBuddyPath,
      settingSources: ["user", "project"],
      permissionMode: "acceptEdits",
      canUseTool: permissionGuard,
      includePartialMessages: false,
      maxTurns: Number(process.env.BUILDTWIN_CODEBUDDY_MAX_TURNS || 24),
      maxBudgetUsd: Number(process.env.BUILDTWIN_CODEBUDDY_MAX_BUDGET_USD || 5),
      systemPrompt: { append: "You are governed by the human-approved BuildTwin job and promoted safeguards included in the prompt. Never claim an action succeeded without tool evidence." },
      stderr: (data) => {
        const message = clip(data, 1200);
        if (message) void emit(job.id, "runner.stderr", "CodeBuddy diagnostic", { message }).catch(() => {});
      },
    },
  });

  for await (const message of run) {
    if (message.session_id) sessionId = message.session_id;
    if (message.type === "system" && message.subtype === "init") {
      await emit(job.id, "codebuddy.session", `CodeBuddy ${message.codebuddy_code_version ?? "session"} connected`, {
        model: message.model,
        tools: message.tools,
        cwd: message.cwd,
      }, sessionId);
      continue;
    }
    if (message.type === "assistant") {
      for (const block of message.message.content) {
        if (block.type === "text" && clip(block.text)) {
          finalSummary = block.text;
          await emit(job.id, "codebuddy.assistant", clip(block.text, 500), { text: clip(block.text, 2400) }, sessionId);
        } else if (block.type === "tool_use") {
          const target = targetFromInput(block.input);
          if (/^(Edit|Write|MultiEdit|NotebookEdit)$/i.test(block.name) && target) touchedFiles.add(target);
          if (/^(Bash|PowerShell)$/i.test(block.name) && typeof block.input.command === "string") testCommands.add(clip(block.input.command, 600));
          await emit(job.id, "codebuddy.tool", `${block.name}${target ? ` · ${target}` : ""}`, { tool: block.name, target }, sessionId);
        } else if (block.type === "tool_result") {
          const output = typeof block.content === "string" ? block.content : JSON.stringify(block.content ?? "");
          await emit(job.id, "codebuddy.tool_result", "Tool result received", { preview: clip(output, 1200) }, sessionId);
        }
      }
      continue;
    }
    if (message.type === "system" && ["task_started", "task_progress", "task_updated", "task_notification", "status"].includes(message.subtype)) {
      await emit(job.id, "codebuddy.status", `CodeBuddy ${message.subtype.replaceAll("_", " ")}`, { subtype: message.subtype }, sessionId);
      continue;
    }
    if (message.type === "result") {
      const success = message.subtype === "success" && !message.is_error;
      if (success && message.result) finalSummary = message.result;
      resultMetadata = {
        subtype: message.subtype,
        durationMs: message.duration_ms,
        turns: message.num_turns,
        costUsd: message.total_cost_usd,
        usage: message.usage,
        permissionDenials: message.permission_denials?.length ?? 0,
      };
      await emit(job.id, "codebuddy.result", success ? "CodeBuddy completed successfully" : "CodeBuddy reported an execution failure", resultMetadata, sessionId);
      if (!success) throw new Error(("errors" in message ? message.errors?.join("; ") : "") || `CodeBuddy ended with ${message.subtype}.`);
    }
  }

  const metadata = { ...resultMetadata, touchedFiles: [...touchedFiles], commands: [...testCommands] };
  await api(`/api/runner/jobs/${job.id}/complete`, {
    status: "completed",
    summary: clip(finalSummary, 12000) || "CodeBuddy completed without a text summary.",
    sessionId,
    metadata,
  });
}

async function main() {
  process.stdout.write(`BuildTwin runner ${runnerId}\nProject: ${projectPath}\nControl plane: ${apiUrl}\n`);
  while (true) {
    try {
      const { job } = await api("/api/runner/jobs/claim", { runnerId });
      if (job) {
        process.stdout.write(`Claimed ${job.id}: ${clip(job.objective, 160)}\n`);
        try {
          await execute(job);
          process.stdout.write(`Completed ${job.id}\n`);
        } catch (error) {
          const message = error instanceof Error ? error.message : String(error);
          await api(`/api/runner/jobs/${job.id}/complete`, { status: "failed", error: clip(message, 4000) }).catch(() => {});
          process.stderr.write(`Failed ${job.id}: ${message}\n`);
        }
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      process.stderr.write(`Runner connection error: ${message}\n`);
    }
    if (once) break;
    await delay(pollMs);
  }
}

await main();
