import { and, desc, eq } from "drizzle-orm";
import { getDb } from "../db";
import { agentRuns, auditEvents, decisions, evidenceSources, orchestrationRuns, policies } from "../db/schema";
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
  builder_handoff: "CodeBuddy build-handoff agent",
  verifier: "Verifier",
  safeguard_curator: "Safeguard curator",
};

const DEFAULT_MISSIONS: Record<SpecialistRole, string> = {
  evidence_scout: "Find which supplied evidence supports, weakens, or leaves gaps in the objective.",
  conflict_analyst: "Identify contradictions, ambiguity, hidden assumptions, and approval-boundary risks.",
  builder_handoff: "Turn the grounded objective into a structured action request for a separate CodeBuddy coding session.",
  verifier: "Evaluate whether the proposed handoff is grounded, scoped, testable, and honest about execution.",
  safeguard_curator: "Propose a reusable safeguard based on the evidence, handoff, and verification result.",
};

const PLANNER_PROMPT = `You are the planner in a bounded product-engineering agent runtime. Return JSON only.
Create a specific mission for each required specialist: evidence_scout, conflict_analyst, builder_handoff, verifier, safeguard_curator. Keep exactly those five roles and at most five steps. Evidence scout and conflict analyst are independent; builder_handoff depends on both; verifier depends on builder_handoff; safeguard_curator depends on verifier. Do not claim tools, code changes, tests, or deployments occurred.
Schema: {"summary":"string","steps":[{"role":"one of the required roles","mission":"string","dependsOn":["role"]}],"successCriteria":["string"]}.`;

const SPECIALIST_PROMPTS: Record<SpecialistRole, string> = {
  evidence_scout: `You are an evidence scout. Analyze only the evidence supplied in the input. Mark stale evidence and gaps explicitly. Return JSON only: {"findings":[{"claim":"string","support":"string","sourceIds":["string"],"confidence":"high|medium|low"}],"gaps":["string"],"staleSources":["string"]}. Never invent sources.`,
  conflict_analyst: `You are a conflict analyst. Compare the objective, approved decision if present, and supplied evidence. Return JSON only: {"conflicts":[{"issue":"string","evidence":"string","impact":"string"}],"assumptions":["string"],"approvalRisks":["string"],"recommendation":"string"}. Do not claim any implementation happened.`,
  builder_handoff: `You are a build-handoff specialist in a deployed web app. You cannot access or modify the user's local repository and must never claim code changed, commands ran, tests passed, or deployment occurred. Produce a real structured request that CodeBuddy can execute later. Return JSON only: {"artifactType":"codebuddy.handoff.v1","title":"string","summary":"string","repositoryContext":{"known":["string"],"unknown":["string"]},"actionRequest":{"intent":"string","suggestedFiles":["string"],"implementationSteps":["string"],"acceptanceCriteria":["string"],"constraints":["string"]},"claims":{"codeChanged":false,"testsRan":false,"deploymentPerformed":false}}.`,
  verifier: `You are a verifier reviewing a proposed CodeBuddy handoff, not executed code. Check grounding, scope, tenant/auth safety, testability, and that it does not claim execution. Return JSON only: {"verdict":"pass|needs_revision","checks":[{"name":"string","passed":true,"detail":"string"}],"risks":["string"],"requiredRevisions":["string"]}. Never report runtime tests as executed.`,
  safeguard_curator: `You are a safeguard curator. Propose, but do not promote or enforce, one reusable rule supported by this run. Return JSON only: {"title":"string","rule":"string","rationale":"string","trigger":"string","enforcementPoints":["string"],"status":"proposed"}. Do not claim the rule was installed.`,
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

export async function executeAgentRuntime(request: RuntimeRequest) {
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
    status: "running",
    model: config.model,
    metadataJson: { evidenceCount: evidence.length },
    startedAt: new Date(),
  }).returning();

  try {
    const plannerOutput = await runSpecialist({
      config, userId: request.userId, decisionId: decision?.id ?? null, orchestrationRunId: run.id,
      sequence: 0, role: "planner", mission: "Create a bounded, dependency-aware specialist plan.",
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

    const verification = await runSpecialist({
      config, userId: request.userId, decisionId: decision?.id ?? null, orchestrationRunId: run.id,
      sequence: 4, role: "verifier", mission: mission("verifier"), prompt: SPECIALIST_PROMPTS.verifier,
      input: { objective, approvedDecision: decisionContext, handoff, evidenceScout: scout, conflictAnalysis: conflicts, mission: mission("verifier") },
    });
    const safeguard = await runSpecialist({
      config, userId: request.userId, decisionId: decision?.id ?? null, orchestrationRunId: run.id,
      sequence: 5, role: "safeguard_curator", mission: mission("safeguard_curator"), prompt: SPECIALIST_PROMPTS.safeguard_curator,
      input: { objective, handoff, verification, conflictAnalysis: conflicts, mission: mission("safeguard_curator") },
    });

    const completedAt = new Date();
    const safeguardTitle = typeof safeguard.title === "string" ? safeguard.title.trim().slice(0, 300) : "BuildTwin safeguard candidate";
    const safeguardRule = typeof safeguard.rule === "string" ? safeguard.rule.trim().slice(0, 8_000) : "Review this run before repeating the same implementation pattern.";
    await db.transaction(async (tx) => {
      await tx.update(orchestrationRuns).set({
        status: "completed", completedAt, updatedAt: completedAt,
        metadataJson: { evidenceCount: evidence.length, specialistCalls: 5, plannerCalls: 1 },
      }).where(and(eq(orchestrationRuns.id, run.id), eq(orchestrationRuns.userId, request.userId)));
      await tx.insert(auditEvents).values({
        userId: request.userId, actor: `agent-runtime:${config.model}`, action: "agent.run.completed",
        target: `orchestration-run:${run.id}`, detail: `Completed six LLM calls for ${request.userLabel}`,
      });
      await tx.insert(policies).values({
        userId: request.userId,
        version: "0.1.0",
        title: safeguardTitle,
        ruleText: safeguardRule,
        status: "candidate",
        sourceIncident: `agent-run:${run.id}`,
      });
      await tx.insert(auditEvents).values({
        userId: request.userId,
        actor: `agent:safeguard-curator:${config.model}`,
        action: "policy.candidate.proposed",
        target: `orchestration-run:${run.id}`,
        detail: safeguardTitle,
      });
    });
    return { ...run, status: "completed", completedAt, handoff, verification, safeguard };
  } catch (error) {
    const completedAt = new Date();
    await db.update(orchestrationRuns).set({
      status: "failed", error: errorMessage(error), completedAt, updatedAt: completedAt,
    }).where(and(eq(orchestrationRuns.id, run.id), eq(orchestrationRuns.userId, request.userId)));
    throw new AgentRuntimeFailedError(run.id, errorMessage(error));
  }
}

export class AgentRuntimeFailedError extends Error {
  constructor(public readonly runId: string, message: string) {
    super(message);
    this.name = "AgentRuntimeFailedError";
  }
}
