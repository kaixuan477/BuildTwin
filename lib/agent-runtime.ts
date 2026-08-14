import { and, asc, desc, eq } from "drizzle-orm";
import { getDb } from "../db";
import {
  agentRuns,
  auditEvents,
  codingJobEvents,
  codingJobs,
  decisions,
  evidenceSources,
  orchestrationRuns,
  policies,
} from "../db/schema";
import { completeJson, getLlmConfig, type JsonObject, type LlmConfig } from "./llm";

type SpecialistRole = "evidence_scout" | "conflict_analyst" | "builder_handoff" | "verifier" | "safeguard_curator";

type RuntimeRequest = {
  userId: string;
  userLabel: string;
  objective?: string;
  decisionId?: number;
};

const ROLE_LABELS: Record<SpecialistRole | "planner", string> = {
  planner: "Planner",
  evidence_scout: "Evidence scout",
  conflict_analyst: "Conflict analyst",
  builder_handoff: "CodeBuddy handoff agent",
  verifier: "Result verifier",
  safeguard_curator: "Safeguard curator",
};

const DEFAULT_MISSIONS: Record<SpecialistRole, string> = {
  evidence_scout: "Find which supplied evidence supports, weakens, or leaves gaps in the objective.",
  conflict_analyst: "Identify contradictions, ambiguity, hidden assumptions, and approval-boundary risks.",
  builder_handoff: "Turn the grounded objective into a structured action request for a separate CodeBuddy coding session.",
  verifier: "Evaluate the real captured CodeBuddy result against the approved handoff and its acceptance criteria.",
  safeguard_curator: "Propose a reusable safeguard only when the completed result contains a verified, repeatable lesson.",
};

const PLANNER_PROMPT = `You are the planner in a bounded product-engineering agent runtime. Return JSON only.
Create a specific mission for each required specialist: evidence_scout, conflict_analyst, builder_handoff, verifier, safeguard_curator. Keep exactly those five roles and at most five steps. Evidence scout and conflict analyst are independent; builder_handoff depends on both; CodeBuddy executes only after human approval; verifier depends on the captured CodeBuddy result; safeguard_curator depends on the result verification. Do not claim tools, code changes, tests, or deployments occurred.
Schema: {"summary":"string","steps":[{"role":"one of the required roles","mission":"string","dependsOn":["role or codebuddy_execution"]}],"successCriteria":["string"]}.`;

const SPECIALIST_PROMPTS: Record<SpecialistRole, string> = {
  evidence_scout: `You are an evidence scout. Analyze only the evidence supplied in the input. Mark stale evidence and gaps explicitly. Return JSON only: {"findings":[{"claim":"string","support":"string","sourceIds":["string"],"confidence":"high|medium|low"}],"gaps":["string"],"staleSources":["string"]}. Never invent sources.`,
  conflict_analyst: `You are a conflict analyst. Compare the objective, approved decision if present, and supplied evidence. Return JSON only: {"conflicts":[{"issue":"string","evidence":"string","impact":"string"}],"assumptions":["string"],"approvalRisks":["string"],"recommendation":"string"}. Do not claim any implementation happened.`,
  builder_handoff: `You are a build-handoff specialist in a deployed web app. You cannot access or modify the user's local repository and must never claim code changed, commands ran, tests passed, or deployment occurred. Produce a real structured request that CodeBuddy can execute later. Return JSON only: {"artifactType":"codebuddy.handoff.v1","title":"string","summary":"string","repositoryContext":{"known":["string"],"unknown":["string"]},"actionRequest":{"intent":"string","suggestedFiles":["string"],"implementationSteps":["string"],"acceptanceCriteria":["string"],"constraints":["string"]},"claims":{"codeChanged":false,"testsRan":false,"deploymentPerformed":false}}.`,
  verifier: `You are the post-execution verifier. CodeBuddy has already run after human approval. Evaluate the approved handoff against only the captured CodeBuddy result, metadata, and event ledger supplied in the input. Do not imply that you opened the repository or independently ran commands. A command is observed, not necessarily passed, unless its captured result proves success. Return JSON only: {"verdict":"pass|fail|inconclusive","summary":"string","acceptanceChecks":[{"criterion":"string","status":"verified|failed|unproven","evidence":["captured evidence reference"]}],"observedChanges":["string"],"observedTests":["string"],"risks":["string"],"requiresHumanReview":true}. Use false for requiresHumanReview only when every material acceptance criterion is verified by captured evidence.`,
  safeguard_curator: `You are a post-verification safeguard curator. Learn only from the supplied approved handoff, real CodeBuddy result, and verifier output. Propose a narrow reusable rule only if the result contains a verified correction, failure, or repeatable lesson. Never claim the rule was installed, promoted, replay-tested, or enforced. Return JSON only: {"shouldPropose":true,"title":"string","rule":"string","rationale":"string","trigger":"string","enforcementPoints":["string"],"evidence":["captured evidence reference"],"status":"proposed"}. If there is no defensible lesson, return shouldPropose false with empty title and rule and explain why in rationale.`,
};

function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : "Agent execution failed for an unknown reason.";
}

function normalizePlan(value: JsonObject) {
  const supplied = Array.isArray(value.steps) ? value.steps : [];
  const missions = new Map<string, string>();
  for (const step of supplied.slice(0, 5)) {
    if (!step || typeof step !== "object") continue;
    const item = step as { role?: unknown; mission?: unknown };
    if (typeof item.role === "string" && typeof item.mission === "string" && item.mission.trim()) {
      missions.set(item.role, item.mission.trim().slice(0, 1200));
    }
  }
  const roles: SpecialistRole[] = ["evidence_scout", "conflict_analyst", "builder_handoff", "verifier", "safeguard_curator"];
  return roles.map((role) => ({ role, mission: missions.get(role) ?? DEFAULT_MISSIONS[role] }));
}

function enforceHandoffClaims(value: JsonObject): JsonObject {
  return {
    ...value,
    artifactType: "codebuddy.handoff.v1",
    claims: { codeChanged: false, testsRan: false, deploymentPerformed: false },
  };
}

async function runSpecialist(args: {
  config: LlmConfig;
  userId: string;
  decisionId: number | null;
  orchestrationRunId: string;
  sequence: number;
  role: SpecialistRole | "planner";
  mission: string;
  prompt: string;
  input: JsonObject;
}) {
  const db = getDb();
  const [step] = await db.insert(agentRuns).values({
    userId: args.userId,
    decisionId: args.decisionId,
    orchestrationRunId: args.orchestrationRunId,
    sequence: args.sequence,
    role: args.role,
    stepName: ROLE_LABELS[args.role],
    detail: args.mission,
    status: "running",
    inputJson: args.input,
    model: args.config.model,
    startedAt: new Date(),
  }).returning({ id: agentRuns.id });

  try {
    const result = await completeJson(args.prompt, args.input, args.config);
    await db.update(agentRuns).set({
      status: "completed",
      output: result.raw,
      outputJson: result.value,
      model: result.model,
      providerRequestId: result.requestId,
      completedAt: new Date(),
    }).where(and(eq(agentRuns.id, step.id), eq(agentRuns.userId, args.userId)));
    return result.value;
  } catch (error) {
    await db.update(agentRuns).set({
      status: "failed",
      error: errorMessage(error),
      completedAt: new Date(),
    }).where(and(eq(agentRuns.id, step.id), eq(agentRuns.userId, args.userId)));
    throw error;
  }
}

async function resolveDecision(userId: string, decisionId?: number) {
  const db = getDb();
  const filters = [eq(decisions.userId, userId)];
  if (decisionId !== undefined) filters.push(eq(decisions.id, decisionId));
  const [decision] = await db.select().from(decisions)
    .where(and(...filters))
    .orderBy(desc(decisions.createdAt))
    .limit(1);
  if (!decision || !decision.chosenOption || !decision.decidedAt) return null;
  return decision;
}

export async function executePlanningRuntime(request: RuntimeRequest) {
  const config = getLlmConfig();
  const decision = await resolveDecision(request.userId, request.decisionId);
  if (request.decisionId !== undefined && !decision) {
    throw new Error("The requested decision does not exist or has not been approved.");
  }
  const objective = request.objective?.trim() || (decision
    ? `${decision.question} Approved answer: ${decision.chosenOption}. ${decision.summary}`
    : "");
  if (!objective) throw new Error("Provide an objective or approve a decision before starting agents.");

  const db = getDb();
  const evidenceRows = await db.select().from(evidenceSources)
    .where(eq(evidenceSources.userId, request.userId))
    .orderBy(desc(evidenceSources.createdAt))
    .limit(30);
  const evidence = evidenceRows.map((item) => ({
    id: String(item.id), provider: item.provider, label: item.label, uri: item.uri,
    snippet: item.snippet, isStale: item.isStale,
  }));
  const decisionContext = decision ? {
    id: decision.id, question: decision.question, chosenOption: decision.chosenOption, summary: decision.summary,
  } : null;

  const [run] = await db.insert(orchestrationRuns).values({
    userId: request.userId,
    decisionId: decision?.id ?? null,
    objective: objective.slice(0, 8000),
    status: "planning",
    model: config.model,
    metadataJson: { evidenceCount: evidence.length, lifecycle: "plan_approve_execute_verify_learn" },
    startedAt: new Date(),
  }).returning();

  try {
    const plannerOutput = await runSpecialist({
      config, userId: request.userId, decisionId: decision?.id ?? null, orchestrationRunId: run.id,
      sequence: 0, role: "planner", mission: "Create the bounded plan for investigation, execution, verification, and learning.",
      prompt: PLANNER_PROMPT, input: { objective, decision: decisionContext, evidenceCount: evidence.length },
    });
    const plan = normalizePlan(plannerOutput);
    const mission = (role: SpecialistRole) => plan.find((item) => item.role === role)?.mission ?? DEFAULT_MISSIONS[role];
    const sharedInput: JsonObject = { objective, approvedDecision: decisionContext, evidence };

    const parallel = await Promise.allSettled([
      runSpecialist({ config, userId: request.userId, decisionId: decision?.id ?? null, orchestrationRunId: run.id,
        sequence: 1, role: "evidence_scout", mission: mission("evidence_scout"), prompt: SPECIALIST_PROMPTS.evidence_scout,
        input: { ...sharedInput, mission: mission("evidence_scout") } }),
      runSpecialist({ config, userId: request.userId, decisionId: decision?.id ?? null, orchestrationRunId: run.id,
        sequence: 2, role: "conflict_analyst", mission: mission("conflict_analyst"), prompt: SPECIALIST_PROMPTS.conflict_analyst,
        input: { ...sharedInput, mission: mission("conflict_analyst") } }),
    ]);
    if (parallel[0].status === "rejected") throw parallel[0].reason;
    if (parallel[1].status === "rejected") throw parallel[1].reason;
    const scout = parallel[0].value;
    const conflicts = parallel[1].value;

    const rawHandoff = await runSpecialist({
      config, userId: request.userId, decisionId: decision?.id ?? null, orchestrationRunId: run.id,
      sequence: 3, role: "builder_handoff", mission: mission("builder_handoff"), prompt: SPECIALIST_PROMPTS.builder_handoff,
      input: { objective, approvedDecision: decisionContext, evidenceScout: scout, conflictAnalysis: conflicts, mission: mission("builder_handoff") },
    });
    const handoff = enforceHandoffClaims(rawHandoff);
    await db.update(agentRuns).set({ outputJson: handoff, output: JSON.stringify(handoff) }).where(and(
      eq(agentRuns.orchestrationRunId, run.id), eq(agentRuns.role, "builder_handoff"), eq(agentRuns.userId, request.userId),
    ));

    const readyAt = new Date();
    await db.transaction(async (tx) => {
      await tx.update(orchestrationRuns).set({
        status: "awaiting_approval",
        updatedAt: readyAt,
        metadataJson: {
          evidenceCount: evidence.length,
          planningCalls: 4,
          postExecutionCalls: 0,
          lifecycle: "plan_approve_execute_verify_learn",
        },
      }).where(and(eq(orchestrationRuns.id, run.id), eq(orchestrationRuns.userId, request.userId)));
      await tx.insert(auditEvents).values({
        userId: request.userId,
        actor: `agent-runtime:${config.model}`,
        action: "agent.plan.awaiting_approval",
        target: `orchestration-run:${run.id}`,
        detail: `Completed four planning calls for ${request.userLabel}; CodeBuddy has not run`,
      });
    });
    return { ...run, status: "awaiting_approval", updatedAt: readyAt, handoff };
  } catch (error) {
    const failedAt = new Date();
    await db.update(orchestrationRuns).set({
      status: "failed", error: errorMessage(error), completedAt: failedAt, updatedAt: failedAt,
    }).where(and(eq(orchestrationRuns.id, run.id), eq(orchestrationRuns.userId, request.userId)));
    throw new AgentRuntimeFailedError(run.id, errorMessage(error));
  }
}

function completedOutput(
  steps: Array<{ role: string; status: string; outputJson: JsonObject | null }>,
  role: SpecialistRole,
) {
  return [...steps].reverse().find((step) => step.role === role && step.status === "completed" && step.outputJson)?.outputJson ?? null;
}

export async function finalizeExecutionRuntime(args: { userId: string; jobId: string }) {
  const config = getLlmConfig();
  const db = getDb();
  const [job] = await db.select().from(codingJobs).where(and(
    eq(codingJobs.id, args.jobId),
    eq(codingJobs.userId, args.userId),
  )).limit(1);
  if (!job || !job.orchestrationRunId) throw new Error("The completed CodeBuddy job has no agent run to review.");
  if (job.status !== "completed" && job.status !== "failed") {
    throw new Error("CodeBuddy must finish before result verification can begin.");
  }

  const [[run], steps, events] = await Promise.all([
    db.select().from(orchestrationRuns).where(and(
      eq(orchestrationRuns.id, job.orchestrationRunId),
      eq(orchestrationRuns.userId, args.userId),
    )).limit(1),
    db.select().from(agentRuns).where(and(
      eq(agentRuns.orchestrationRunId, job.orchestrationRunId),
      eq(agentRuns.userId, args.userId),
    )).orderBy(asc(agentRuns.sequence), asc(agentRuns.createdAt)),
    db.select().from(codingJobEvents).where(and(
      eq(codingJobEvents.jobId, job.id),
      eq(codingJobEvents.userId, args.userId),
    )).orderBy(asc(codingJobEvents.createdAt)).limit(120),
  ]);
  if (!run) throw new Error("The agent run for this CodeBuddy job no longer exists.");
  const handoff = completedOutput(steps, "builder_handoff");
  if (!handoff) throw new Error("The completed CodeBuddy job has no grounded handoff to verify.");

  const existingVerification = completedOutput(steps, "verifier");
  const existingSafeguard = completedOutput(steps, "safeguard_curator");
  if (run.status === "completed" && existingVerification && existingSafeguard) {
    return { runId: run.id, verification: existingVerification, safeguard: existingSafeguard, reused: true };
  }

  const startedReviewAt = new Date();
  await db.update(orchestrationRuns).set({
    status: "reviewing_result",
    error: null,
    updatedAt: startedReviewAt,
  }).where(and(eq(orchestrationRuns.id, run.id), eq(orchestrationRuns.userId, args.userId)));

  const capturedEvents = events.map((event) => ({
    id: event.id,
    type: event.eventType,
    label: event.label,
    payload: event.payloadJson,
    createdAt: event.createdAt.toISOString(),
  }));
  const resultEvidence: JsonObject = {
    jobId: job.id,
    status: job.status,
    codebuddySessionId: job.codebuddySessionId,
    resultSummary: job.resultSummary,
    error: job.error,
    metadata: job.metadataJson,
    promotedSafeguardsApplied: job.policySnapshotJson,
    events: capturedEvents,
  };

  try {
    const verification = existingVerification ?? await runSpecialist({
      config,
      userId: args.userId,
      decisionId: run.decisionId,
      orchestrationRunId: run.id,
      sequence: 4,
      role: "verifier",
      mission: DEFAULT_MISSIONS.verifier,
      prompt: SPECIALIST_PROMPTS.verifier,
      input: { objective: run.objective, approvedHandoff: handoff, codebuddyResult: resultEvidence },
    });
    const safeguard = existingSafeguard ?? await runSpecialist({
      config,
      userId: args.userId,
      decisionId: run.decisionId,
      orchestrationRunId: run.id,
      sequence: 5,
      role: "safeguard_curator",
      mission: DEFAULT_MISSIONS.safeguard_curator,
      prompt: SPECIALIST_PROMPTS.safeguard_curator,
      input: { objective: run.objective, approvedHandoff: handoff, codebuddyResult: resultEvidence, resultVerification: verification },
    });

    const shouldPropose = safeguard.shouldPropose === true;
    const safeguardTitle = typeof safeguard.title === "string" ? safeguard.title.trim().slice(0, 300) : "";
    const safeguardRule = typeof safeguard.rule === "string" ? safeguard.rule.trim().slice(0, 8_000) : "";
    const [existingPolicy] = await db.select({ id: policies.id }).from(policies).where(and(
      eq(policies.userId, args.userId),
      eq(policies.sourceIncident, `coding-job:${job.id}`),
    )).limit(1);
    const completedAt = new Date();
    await db.transaction(async (tx) => {
      await tx.update(orchestrationRuns).set({
        status: "completed",
        error: null,
        completedAt,
        updatedAt: completedAt,
        metadataJson: {
          ...run.metadataJson,
          planningCalls: 4,
          postExecutionCalls: 2,
          codebuddyJobId: job.id,
          codebuddyStatus: job.status,
          verifierVerdict: typeof verification.verdict === "string" ? verification.verdict : "unknown",
          safeguardProposed: shouldPropose && Boolean(safeguardTitle && safeguardRule),
          lifecycle: "plan_approve_execute_verify_learn",
        },
      }).where(and(eq(orchestrationRuns.id, run.id), eq(orchestrationRuns.userId, args.userId)));
      await tx.insert(auditEvents).values({
        userId: args.userId,
        actor: `agent:result-verifier:${config.model}`,
        action: "codebuddy.result.reviewed",
        target: `coding-job:${job.id}`,
        detail: typeof verification.summary === "string" ? verification.summary.slice(0, 2_000) : "Captured CodeBuddy result reviewed",
      });
      if (shouldPropose && safeguardTitle && safeguardRule && !existingPolicy) {
        await tx.insert(policies).values({
          userId: args.userId,
          version: "0.1.0",
          title: safeguardTitle,
          ruleText: safeguardRule,
          status: "candidate",
          sourceIncident: `coding-job:${job.id}`,
        });
        await tx.insert(auditEvents).values({
          userId: args.userId,
          actor: `agent:safeguard-curator:${config.model}`,
          action: "policy.candidate.proposed",
          target: `coding-job:${job.id}`,
          detail: safeguardTitle,
        });
      }
    });
    return { runId: run.id, verification, safeguard, reused: false };
  } catch (error) {
    const failedAt = new Date();
    await db.update(orchestrationRuns).set({
      status: "review_failed",
      error: errorMessage(error),
      updatedAt: failedAt,
    }).where(and(eq(orchestrationRuns.id, run.id), eq(orchestrationRuns.userId, args.userId)));
    throw new AgentRuntimeFailedError(run.id, errorMessage(error));
  }
}

export class AgentRuntimeFailedError extends Error {
  constructor(public readonly runId: string, message: string) {
    super(message);
    this.name = "AgentRuntimeFailedError";
  }
}
