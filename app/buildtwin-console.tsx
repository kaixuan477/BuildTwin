"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { signOut } from "./auth/actions";

type Surface = "live" | "connections" | "agents" | "safeguards" | "overlay";
type OAuthConnection = { provider: "google" | "atlassian"; status: string; label: string; configured: boolean; accountLabel?: string; lastSyncedAt?: string };
type PersistedAgentStep = { id: number; role: string; stepName: string; detail: string; status: string; model: string | null; inputJson: Record<string, unknown>; outputJson: Record<string, unknown> | null; error: string | null; startedAt: string | null; completedAt: string | null };
type PersistedAgentRun = { id: string; objective: string; status: string; model: string; error: string | null; createdAt: string; steps: PersistedAgentStep[] };
type CodingJobEvent = { id: number; eventType: string; label: string; payloadJson: Record<string, unknown>; createdAt: string };
type CodingJob = { id: string; objective: string; status: string; runnerId: string | null; codebuddySessionId: string | null; resultSummary: string | null; error: string | null; metadataJson: Record<string, unknown>; createdAt: string; events: CodingJobEvent[] };
type NotebookAnswer = { answer: string; suggestedPrompt: string; citations: Array<{ id: number; provider: string; label: string; uri: string; snippet: string; isStale: boolean; reason: string }>; conflicts: string[]; confidence: string; model: string };
type SystemStatus = {
  generatedAt: string;
  account: { authenticated: boolean; email: string };
  persistence: { active: boolean; evidenceCount: number; decisionCount: number; policyCount: number; auditCount: number };
  agents: { configured: boolean; runCount: number; stepCount: number; latestRun: { id: string; status: string; model: string; createdAt: string } | null };
  approvals: { jobCount: number; latestJob: { id: string; status: string; codebuddySessionId: string | null; createdAt: string } | null };
  overlay: { configured: boolean; evidenceCount: number };
  safeguards: {
    policyCount: number;
    promotedCount: number;
    auditCount: number;
    recentAudit: Array<{ id: number; actor: string; action: string; target: string | null; detail: string | null; createdAt: string }>;
  };
  google: { configured: boolean; connected: boolean; synced: boolean; accountLabel: string | null; lastSyncedAt: string | null; importedEvidenceCount: number };
  codebuddy: { configured: boolean; eventCount: number; latestJob: { id: string; status: string; codebuddySessionId: string | null; createdAt: string } | null };
};
type TruthTone = "live" | "ready" | "staged" | "checking";

declare global {
  interface Window {
    SpeechRecognition?: new () => SpeechRecognitionLike;
    webkitSpeechRecognition?: new () => SpeechRecognitionLike;
  }
}

type SpeechRecognitionLike = {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  start: () => void;
  stop: () => void;
  onresult: ((event: { results: ArrayLike<{ 0: { transcript: string }; isFinal: boolean }> }) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
};

const navigation: Array<{ id: Surface; label: string; mark: string }> = [
  { id: "live", label: "Scripted example", mark: "DM" },
  { id: "connections", label: "Connections", mark: "CN" },
  { id: "agents", label: "Agent team", mark: "AG" },
  { id: "safeguards", label: "Safeguards", mark: "SG" },
  { id: "overlay", label: "Overlay", mark: "OV" },
];

function TruthBadge({ tone, children }: { tone: TruthTone; children: React.ReactNode }) {
  return <span className={`truth-badge is-${tone}`}>{children}</span>;
}

function DemoIntegrityPanel({ status, microphoneSupported, onNavigate }: { status: SystemStatus | null; microphoneSupported: boolean | null; onNavigate: (surface: Surface) => void }) {
  const proofRows: Array<{ name: string; state: string; tone: TruthTone; proof: string; surface: Surface }> = [
    {
      name: "Supabase account + private data",
      state: status ? "LIVE DATA" : "CHECKING",
      tone: status ? "live" : "checking",
      proof: status ? `${status.account.email} · ${status.persistence.evidenceCount} evidence · ${status.persistence.auditCount} audit events` : "Reading the authenticated database state…",
      surface: "live",
    },
    {
      name: "GLM Agent Team",
      state: status?.agents.runCount ? "LIVE DATA" : status?.agents.configured ? "READY" : status ? "SETUP NEEDED" : "CHECKING",
      tone: status?.agents.runCount ? "live" : status ? "ready" : "checking",
      proof: status?.agents.runCount ? `${status.agents.runCount} persisted run${status.agents.runCount === 1 ? "" : "s"} · ${status.agents.stepCount} saved model steps · ${status.agents.latestRun?.model}` : "Real four-call runtime; prepare a handoff to create proof.",
      surface: "agents",
    },
    {
      name: "Human approval + CodeBuddy job",
      state: status?.approvals.jobCount ? "LIVE DATA" : status ? "READY" : "CHECKING",
      tone: status?.approvals.jobCount ? "live" : status ? "ready" : "checking",
      proof: status?.approvals.jobCount ? `${status.approvals.jobCount} persisted job${status.approvals.jobCount === 1 ? "" : "s"} · latest is ${status.approvals.latestJob?.status}` : "Approval route is live; no handoff job has been approved yet.",
      surface: "agents",
    },
    {
      name: "Grounded Overlay Q&A",
      state: status?.overlay.configured ? "LIVE CALL" : status ? "SETUP NEEDED" : "CHECKING",
      tone: status?.overlay.configured ? "live" : status ? "ready" : "checking",
      proof: status?.overlay.configured ? `Questions call GLM against ${status.overlay.evidenceCount} stored evidence records; returned citations are validated.` : "The Overlay UI is present, but the model runtime is not configured.",
      surface: "overlay",
    },
    {
      name: "Browser microphone",
      state: microphoneSupported === null ? "CHECKING" : microphoneSupported ? "AVAILABLE" : "UNAVAILABLE",
      tone: microphoneSupported === null ? "checking" : microphoneSupported ? "live" : "ready",
      proof: microphoneSupported ? "Real opt-in browser speech recognition. Computer audio is not captured." : "This browser does not expose SpeechRecognition; typed questions still work.",
      surface: "overlay",
    },
    {
      name: "Safeguard promotion + audit",
      state: status?.safeguards.promotedCount ? "LIVE DATA" : status ? "DB-BACKED" : "CHECKING",
      tone: status?.safeguards.policyCount ? "live" : status ? "ready" : "checking",
      proof: status ? `${status.safeguards.policyCount} stored polic${status.safeguards.policyCount === 1 ? "y" : "ies"} · ${status.safeguards.promotedCount} promoted · ${status.safeguards.auditCount} audit events` : "Reading policy history…",
      surface: "safeguards",
    },
    {
      name: "Stored demo record viewer",
      state: status?.persistence.decisionCount ? "STORED RECORDS" : status ? "READY" : "CHECKING",
      tone: status?.persistence.decisionCount ? "live" : status ? "ready" : "checking",
      proof: status ? `The viewer queries Supabase live, but records may be seeded examples · ${status.persistence.decisionCount} stored decision${status.persistence.decisionCount === 1 ? "" : "s"}` : "Reading decision state…",
      surface: "live",
    },
    {
      name: "Google Drive + Docs",
      state: status?.google.synced ? "SYNCED" : status?.google.connected ? "CONNECTED" : status?.google.configured ? "READY" : status ? "SETUP NEEDED" : "CHECKING",
      tone: status?.google.synced ? "live" : status ? "ready" : "checking",
      proof: status?.google.synced ? `${status.google.accountLabel} · ${status.google.importedEvidenceCount} imported records · synced ${new Date(status.google.lastSyncedAt!).toLocaleString()}` : status?.google.connected ? `${status.google.accountLabel} is connected; run Sync now to import evidence.` : "OAuth and sync backend exist; credentials and consent are still required.",
      surface: "connections",
    },
    {
      name: "CodeBuddy IDE hooks",
      state: status?.codebuddy.eventCount ? "SYNCED" : status?.codebuddy.configured ? "READY" : status ? "SETUP NEEDED" : "CHECKING",
      tone: status?.codebuddy.eventCount ? "live" : status ? "ready" : "checking",
      proof: status?.codebuddy.eventCount ? `${status.codebuddy.eventCount} hook events received${status.codebuddy.latestJob?.codebuddySessionId ? ` · session ${status.codebuddy.latestJob.codebuddySessionId.slice(0, 8)}` : ""}` : "Signed hook backend exists; install and pair the CodeBuddy plugin to produce live evidence.",
      surface: "agents",
    },
  ];

  return (
    <details className="integrity-panel">
      <summary>
        <span><strong>Demo integrity</strong><small>Inspect what is live, merely ready, or staged.</small></span>
        <span className="integrity-summary"><TruthBadge tone="live">REAL BACKEND</TruthBadge><TruthBadge tone="staged">STAGED SCENE</TruthBadge></span>
      </summary>
      <div className="truth-legend">
        <span><TruthBadge tone="live">LIVE / DB-BACKED</TruthBadge> produced by the deployed backend or browser</span>
        <span><TruthBadge tone="ready">READY</TruthBadge> implemented, but not connected or exercised</span>
        <span><TruthBadge tone="staged">STAGED / UI ONLY</TruthBadge> scripted narrative or local interface state</span>
      </div>
      <div className="proof-ledger" role="table" aria-label="BuildTwin implementation status">
        <div className="proof-ledger-head" role="row"><span role="columnheader">Capability</span><span role="columnheader">Status</span><span role="columnheader">Inspectable proof</span><span role="columnheader">Open</span></div>
        {proofRows.map((row) => (
          <div className="proof-row" role="row" key={row.name}>
            <strong role="cell">{row.name}</strong>
            <span role="cell"><TruthBadge tone={row.tone}>{row.state}</TruthBadge></span>
            <p role="cell">{row.proof}</p>
            <span role="cell" className="proof-action"><button type="button" onClick={() => onNavigate(row.surface)}>View</button></span>
          </div>
        ))}
      </div>
      <div className="staged-disclosure">
        <TruthBadge tone="staged">STAGED</TruthBadge>
        <p><strong>Scripted walkthrough:</strong> Orbit Notes, Maya/Eli, transcript, timing, grounding score, animated run and demo safeguard are examples. Nonfunctional connector permissions and agent editor forms have been removed; the floating companion remains explicitly labeled as a staged preview.</p>
      </div>
    </details>
  );
}

const connections = [
  { id: "codebuddy", name: "CodeBuddy", initials: "CB", use: "IDE hook evidence", status: "Plugin ready", truth: "Pair outside this page", tone: "indigo" },
  { id: "confluence", name: "Confluence", initials: "CF", use: "Atlassian evidence", status: "OAuth ready", truth: "Real backend; optional", tone: "blue" },
  { id: "google", name: "Google Workspace", initials: "GW", use: "Drive and Docs evidence", status: "OAuth ready", truth: "Real connect + sync", tone: "green" },
  { id: "jira", name: "Jira", initials: "JI", use: "Atlassian tickets", status: "OAuth ready", truth: "Real backend; optional", tone: "orange" },
  { id: "codex", name: "Codex", initials: "CX", use: "Coding-session memory", status: "UI scaffold", truth: "Adapter not shipped", tone: "black" },
  { id: "claude", name: "Claude Code", initials: "CC", use: "Coding-session memory", status: "UI scaffold", truth: "Adapter not shipped", tone: "sand" },
];

const agentDefinitions = [
  { id: "director", name: "Cue director", mark: "01", responsibility: "Break a live request into a bounded, dependency-aware plan.", trigger: "Objective received", tools: ["Project memory", "Agent router"], boundary: "Plan only" },
  { id: "evidence", name: "Evidence scout", mark: "02", responsibility: "Retrieve claims from connected sources and preserve citations.", trigger: "Plan ready", tools: ["Product memory", "Google Drive"], boundary: "Read only" },
  { id: "conflict", name: "Conflict analyst", mark: "03", responsibility: "Find disagreement, ambiguity, stale sources, and approval risks.", trigger: "Plan ready", tools: ["Evidence ledger", "Decision store"], boundary: "Analyze only" },
  { id: "handoff", name: "Handoff agent", mark: "04", responsibility: "Turn grounded findings into an honest, testable CodeBuddy request.", trigger: "Evidence returned", tools: ["Handoff schema"], boundary: "Draft only" },
  { id: "verifier", name: "Result verifier", mark: "05", responsibility: "Compare captured CodeBuddy changes and checks with the approved handoff.", trigger: "CodeBuddy stops", tools: ["Hook ledger", "Git evidence"], boundary: "Verify, never act" },
  { id: "learner", name: "Safeguard curator", mark: "06", responsibility: "Turn a verified correction into a narrow reusable policy candidate.", trigger: "Result verified", tools: ["Verification record", "Policy store"], boundary: "Propose only" },
];

const runTasks = [
  { name: "Cue director", detail: "Locks the approved roles decision", output: "decision/role-access" },
  { name: "Build agent", detail: "Adds membership roles and route checks", output: "4 files changed" },
  { name: "Verification agent", detail: "Runs tenant-boundary acceptance suite", output: "14 checks" },
  { name: "Safeguard curator", detail: "Records the verified authorization rule", output: "candidate SG-07" },
];

function AudioWave({ quiet = false }: { quiet?: boolean }) {
  return (
    <span className={`audio-wave ${quiet ? "is-quiet" : ""}`} aria-hidden="true">
      {[10, 18, 7, 24, 13, 20, 8, 16, 11].map((height, index) => (
        <i key={`${height}-${index}`} style={{ height }} />
      ))}
    </span>
  );
}

function PageHeader({ title, description, action }: { title: string; description: string; action?: React.ReactNode }) {
  return (
    <header className="page-header">
      <div>
        <h1>{title}</h1>
        <p>{description}</p>
      </div>
      {action}
    </header>
  );
}

function RunTask({ index, phase, overrideOutput }: { index: number; phase: number; overrideOutput?: string }) {
  const task = runTasks[index];
  const activePhase = index + 4;
  const complete = phase > activePhase;
  const active = phase === activePhase;
  return (
    <li className={`run-task ${complete ? "is-complete" : ""} ${active ? "is-active" : ""}`}>
      <span className="task-index">{complete ? "OK" : task.name.split(" ")[0].slice(0, 2).toUpperCase()}</span>
      <div>
        <strong>{task.name}</strong>
        <p>{task.detail}</p>
        <code>{overrideOutput ?? task.output}</code>
      </div>
    </li>
  );
}

const providerLabels: Record<string, string> = {
  "codebuddy-session": "AI SESSION",
  schema: "CODE",
  "confluence-doc": "CONFLUENCE",
};

const fallbackEvidence = [
  { id: -1, provider: "codebuddy-session", label: "CodeBuddy session · May 12", snippet: "Workspaces stay private and owner-controlled.", isStale: false },
  { id: -2, provider: "schema", label: "schema.prisma · line 28", snippet: "Workspace.ownerId is required and unique.", isStale: false },
  { id: -3, provider: "confluence-doc", label: "Workspace model · stale", snippet: "All team members can edit shared workspaces.", isStale: true },
];

type ProductTwinData = {
  decision: { question: string; chosenOption: string | null; decidedAt: string | null } | null;
  evidence: Array<{ id: number; label: string; snippet: string }>;
  verification: { status: string; output: string | null } | null;
  policy: { title: string; version: string; status: string } | null;
};

function ProductTwinModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [data, setData] = useState<ProductTwinData | null>(null);

  useEffect(() => {
    if (!open) return;
    fetch("/api/product-twin/current")
      .then((response) => response.json())
      .then((result) => setData(result))
      .catch(() => {});
  }, [open]);

  if (!open) return null;

  const decision = data?.decision;
  const evidenceCount = data?.evidence.length ?? 0;

  return (
    <div className="product-twin-overlay" role="dialog" aria-modal="true" aria-labelledby="product-twin-title">
      <div className="product-twin-panel">
        <div className="product-twin-head">
          <span className="tape-label">STORED DEMO RECORDS</span>
          <button type="button" className="product-twin-close" onClick={onClose} aria-label="Close stored record viewer">Close</button>
        </div>
        <div className="record-disclosure"><TruthBadge tone="staged">CONTENT MAY BE SEEDED</TruthBadge><p>This viewer queries Supabase live. The records themselves may come from first-run demo seed data until real Google and CodeBuddy evidence replaces them.</p></div>
        {decision ? (
          <>
            <h2 id="product-twin-title">“{decision.question}”{decision.chosenOption ? ` \u2192 ${decision.chosenOption}` : ""}</h2>
            <ul className="product-twin-tree">
              <li>
                decided {decision.decidedAt ? new Date(decision.decidedAt).toLocaleString() : "— not yet decided"}
              </li>
              <li>
                grounded in {evidenceCount} evidence source{evidenceCount === 1 ? "" : "s"}
                {evidenceCount > 0 ? (
                  <ul>
                    {data!.evidence.map((item) => (
                      <li key={item.id}>{item.label}: “{item.snippet}”</li>
                    ))}
                  </ul>
                ) : null}
              </li>
              <li>
                verified {data?.verification ? `— ${data.verification.output} (${data.verification.status})` : "— not yet run"}
              </li>
              <li>
                constrained by {data?.policy ? `${data.policy.title} · v${data.policy.version} (${data.policy.status})` : "no safeguard promoted yet"}
              </li>
            </ul>
          </>
        ) : (
          <p>Loading the stored decision, evidence, verification, and safeguard records from Supabase…</p>
        )}
      </div>
    </div>
  );
}

function LiveSurface({ announce }: { announce: (message: string) => void }) {
  const [phase, setPhase] = useState(3);
  const [choice, setChoice] = useState<"viewer" | "editor">("editor");
  const [evidenceOpen, setEvidenceOpen] = useState(true);
  const [productTwinOpen, setProductTwinOpen] = useState(false);

  useEffect(() => {
    if (phase !== 1 && phase !== 2 && (phase < 4 || phase > 7)) return;
    const timer = window.setTimeout(() => setPhase((current) => current + 1), phase < 4 ? 850 : 1050);
    return () => window.clearTimeout(timer);
  }, [phase]);

  const startDemo = () => {
    setPhase(1);
    announce("Replaying the scripted walkthrough. This is not live meeting telemetry.");
  };

  const approve = () => {
    setPhase(4);
    announce(`The scripted ${choice === "editor" ? "viewer and editor" : "viewer-only"} path is playing. No database record or agent run was created.`);
  };

  return (
    <section className="surface live-surface" aria-labelledby="live-title">
      <PageHeader
        title="Scripted walkthrough of the BuildTwin loop."
        description="Everything in the scene below is an example, not live meeting telemetry. Use Agent Team, Overlay, Connections and Safeguards to exercise the deployed features."
        action={<div className="page-actions"><button className="button button-ink" type="button" onClick={startDemo}>{phase === 1 || phase === 2 ? "Scripted example playing" : "Replay scripted example"}</button><button className="button button-acid" type="button" onClick={() => setProductTwinOpen(true)}>Inspect stored demo records</button></div>}
      />

      <div className="demo-notice">
        <span className="demo-stamp">STAGED SCENE</span>
        <p>Orbit Notes, the speakers, transcript, audio visualization, 94% score, agent animation and SG-07 story are scripted. Any loaded decision or evidence is stored in Supabase, but may be first-run demo seed data.</p>
        <span className="demo-time">02:14 / 03:00</span>
      </div>

      <div className="cue-grid">
        <section className="room-log" aria-labelledby="room-log-title">
          <div className="section-cap">
            <div><h2 id="room-log-title">Room log</h2><span>Scripted product conversation</span></div>
            <TruthBadge tone="staged">PLAYBACK</TruthBadge>
          </div>
          <div className="speaker-line">
            <span className="speaker">M</span>
            <div><strong>Maya</strong><time>09:41</time><p>Customers keep asking to share a workspace with their team.</p></div>
          </div>
          <div className="speaker-line">
            <span className="speaker speaker-blue">E</span>
            <div><strong>Eli</strong><time>09:42</time><p>Let’s add sharing this week. It should be simple, right?</p></div>
          </div>
          <div className={`signal-cue ${phase >= 2 ? "is-found" : ""}`}>
            <div className="cue-number">CUE 12</div>
            <strong>{phase === 1 ? "Listening for decisions…" : "Ownership model changed"}</strong>
            <p>{phase === 1 ? "BuildTwin is matching the conversation to the product history." : "“Sharing” conflicts with the current one-owner workspace model."}</p>
          </div>
          <div className="listen-line"><AudioWave quiet={phase > 3} /><span>{phase <= 2 ? "Scripted audio visualization" : "Illustrative decision cue"}</span></div>
        </section>

        <section className="decision-sheet" aria-labelledby="decision-title">
          <div className="decision-ruler"><span>DEMO QUESTION</span><span>STAGED SCORE 94%</span></div>
          <h2 id="decision-title">Who can change a shared workspace?</h2>
          <p className="decision-summary">The current product assumes one owner. Team sharing introduces permissions that do not exist yet.</p>

          <button className="evidence-toggle" type="button" aria-expanded={evidenceOpen} onClick={() => setEvidenceOpen((open) => !open)}>
            <span className="source-clips" aria-hidden="true"><i>AI</i><i>DB</i><i>CF</i></span>
            <span><strong>3 example sources</strong><small>Scripted coding session, schema, and Confluence</small></span>
            <span className="text-action">{evidenceOpen ? "Hide evidence" : "Inspect evidence"}</span>
          </button>

          {evidenceOpen ? (
            <div className="evidence-list">
              {fallbackEvidence.map((item) => (
                <div key={item.id} className={item.isStale ? "is-conflict" : ""}>
                  <span className="source-tag">{providerLabels[item.provider] ?? item.provider.toUpperCase()}</span>
                  <p>{item.snippet}</p>
                  <span className="evidence-reference">Example reference · {item.label}</span>
                </div>
              ))}
            </div>
          ) : null}

          <fieldset className="choice-fieldset">
            <legend>Choose the product rule</legend>
            <label className={choice === "viewer" ? "is-selected" : ""}>
              <input type="radio" name="access" value="viewer" checked={choice === "viewer"} onChange={() => setChoice("viewer")} />
              <span><strong>Viewers only</strong><small>Members can read; only the owner can change content.</small></span>
              <em>2 days</em>
            </label>
            <label className={choice === "editor" ? "is-selected" : ""}>
              <input type="radio" name="access" value="editor" checked={choice === "editor"} onChange={() => setChoice("editor")} />
              <span><strong>Viewers + editors</strong><small>Explicit roles; the owner keeps control of membership.</small></span>
              <em>RECOMMENDED</em>
            </label>
          </fieldset>

          <div className="human-gate">
            <div><span>SCRIPTED CONTROL</span><p>This only advances the example. Use Agent Team for a real run.</p></div>
            <button className="go-button" type="button" onClick={approve} disabled={phase >= 4 && phase < 8}><span>GO</span>Continue scripted example</button>
          </div>
        </section>

        <aside className="run-sheet" aria-labelledby="run-sheet-title">
          <div className="section-cap">
            <div><h2 id="run-sheet-title">Illustrated run sheet</h2><span>Scripted handoff sequence</span></div>
            <TruthBadge tone="staged">DEMO</TruthBadge>
          </div>
          <ol className="run-list">
            {runTasks.map((task, index) => (
              <RunTask key={task.name} index={index} phase={phase} />
            ))}
          </ol>
          <div className={`safeguard-result ${phase >= 8 ? "is-visible" : ""}`}>
            <span className="tape-label">DEMO SAFEGUARD</span>
            <strong>Check tenant membership on every workspace route.</strong>
            <p>Derived from incident 04 · backed by 6 regression tests · promotion still requires approval.</p>
            <button type="button" onClick={() => setProductTwinOpen(true)}>Inspect stored demo records</button>
          </div>
        </aside>
      </div>

      <div className="value-loop" aria-label="BuildTwin value loop">
        {["Conversation signal", "Cited evidence", "Human decision", "Agent handoff", "Executable verification", "Learned safeguard"].map((step, index) => (
          <div key={step} className={phase >= Math.min(index + 1, 8) ? "is-lit" : ""}><span>{String(index + 1).padStart(2, "0")}</span><strong>{step}</strong></div>
        ))}
      </div>

      <ProductTwinModal open={productTwinOpen} onClose={() => setProductTwinOpen(false)} />
    </section>
  );
}

function ConnectionsSurface({ announce }: { announce: (message: string) => void }) {
  const router = useRouter();
  const [oauthConnections, setOauthConnections] = useState<OAuthConnection[]>([]);
  const [syncing, setSyncing] = useState<string | null>(null);
  const refreshConnections = () => fetch("/api/connections")
    .then((response) => response.ok ? response.json() : Promise.reject(new Error("Could not load connections")))
    .then((data) => setOauthConnections(data.connections ?? []))
    .catch(() => setOauthConnections([]));

  useEffect(() => { refreshConnections(); }, []);

  const providerFor = (id: string) => id === "google" ? "google" : id === "confluence" || id === "jira" ? "atlassian" : null;
  const connectionState = (id: string) => {
    const provider = providerFor(id);
    return provider ? oauthConnections.find((item) => item.provider === provider) : undefined;
  };
  const configure = async (id: string, name: string) => {
    const provider = providerFor(id);
    if (!provider) return;
    const state = connectionState(id);
    if (!state || state.status !== "connected") {
      router.push(`/api/oauth/${provider}/start`);
      return;
    }
    setSyncing(provider);
    try {
      const response = await fetch(`/api/connections/${provider}/sync`, { method: "POST" });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "Sync failed");
      announce(`${name} synced ${data.synced ?? data.imported ?? data.count ?? "new"} evidence records.`);
      await refreshConnections();
    } catch (error) {
      announce(error instanceof Error ? error.message : `${name} could not sync.`);
    } finally {
      setSyncing(null);
    }
  };

  return (
    <section className="surface connections-surface" aria-labelledby="connections-title">
      <PageHeader
        title="Connect the sources that work today."
        description="A button appears only when that provider’s OAuth backend is configured. Coding-tool rows and unavailable providers are read-only implementation status."
      />
      <div className="connection-legend"><span>CONNECTION</span><span>IMPLEMENTATION STATUS</span><span>AVAILABLE ACTION</span></div>
      <div className="connection-ledger">
        {connections.map((connection) => {
          const provider = providerFor(connection.id);
          const state = connectionState(connection.id);
          const connected = state?.status === "connected";
          const configured = Boolean(state?.configured);
          const lastSynced = state?.lastSyncedAt ? new Date(state.lastSyncedAt).toLocaleString() : null;
          const implementationStatus = connected ? "Connected" : provider ? (state ? (configured ? connection.status : "Not configured") : "Checking status…") : connection.status;
          return (
            <article className="connection-row" key={connection.id}>
              <div className="connection-name"><span className={`provider-mark ${connection.tone}`} aria-hidden="true">{connection.initials}</span><div><h2>{connection.name}</h2><p>{connection.use}</p></div></div>
              <span className={`adapter-status ${connected ? "" : "is-available"}`}><i /><span><strong>{implementationStatus}</strong><small>{lastSynced ? `Last synced ${lastSynced}` : state?.accountLabel ?? (provider && state && !configured ? "Credentials were intentionally not supplied" : connection.truth)}</small></span></span>
              {provider && (configured || connected) ? (
                <button className="row-action" type="button" disabled={syncing === provider} onClick={() => configure(connection.id, connection.name)}>{connected ? (syncing === provider ? "Syncing evidence…" : "Sync evidence now") : "Connect account"}</button>
              ) : (
                <span className="connection-next">{connection.id === "codebuddy" ? "Pair in the CodeBuddy IDE" : provider ? (state ? "No action until credentials are added" : "Checking available actions…") : "Not available in this demo"}</span>
              )}
            </article>
          );
        })}
      </div>
      <div className="connection-footnote">
        <strong>Only real actions remain clickable</strong>
        <p>Connect and Sync call the deployed OAuth backend and persist imported evidence. CodeBuddy pairing happens inside CodeBuddy, so it is shown here as read-only status. Unshipped Codex, Claude Code and custom MCP configuration controls have been removed.</p>
      </div>
    </section>
  );
}

function AgentsSurface({ announce }: { announce: (message: string) => void }) {
  const [activeId, setActiveId] = useState("director");
  const [objective, setObjective] = useState("Implement the approved shared-workspace roles decision without losing owner control.");
  const [realRun, setRealRun] = useState<PersistedAgentRun | null>(null);
  const [running, setRunning] = useState(false);
  const [runError, setRunError] = useState("");
  const [codingJob, setCodingJob] = useState<CodingJob | null>(null);
  const [dispatching, setDispatching] = useState(false);
  const activeAgent = agentDefinitions.find((agent) => agent.id === activeId) ?? agentDefinitions[0];

  const loadRun = () => fetch("/api/agent-runs?limit=1")
    .then((response) => response.ok ? response.json() : Promise.reject(new Error("Could not load agent runs")))
    .then((data) => setRealRun(data.current ?? null))
    .catch(() => setRealRun(null));

  const loadCodingJob = () => fetch("/api/coding-jobs")
    .then((response) => response.ok ? response.json() : Promise.reject(new Error("Could not load CodeBuddy jobs")))
    .then((data) => setCodingJob(data.current ?? null))
    .catch(() => setCodingJob(null));

  useEffect(() => {
    void Promise.all([loadRun(), loadCodingJob()]);
    const timer = window.setInterval(() => { void Promise.all([loadRun(), loadCodingJob()]); }, 2500);
    return () => window.clearInterval(timer);
  }, []);

  const startAgents = async () => {
    setRunning(true);
    setRunError("");
    try {
      const response = await fetch("/api/agent-runs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ objective }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "Agent run failed");
      announce(`Planning run ${data.run.id.slice(0, 8)} prepared a grounded handoff with four persisted LLM calls. CodeBuddy has not run yet.`);
      await loadRun();
    } catch (error) {
      const message = error instanceof Error ? error.message : "The agent runtime could not complete.";
      setRunError(message);
      announce(message);
      await loadRun();
    } finally {
      setRunning(false);
    }
  };

  const dispatchToCodeBuddy = async () => {
    if (!realRun) return;
    setDispatching(true);
    setRunError("");
    try {
      const response = await fetch("/api/coding-jobs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ orchestrationRunId: realRun.id }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "CodeBuddy dispatch failed");
      announce(`CodeBuddy job ${data.job.id.slice(0, 8)} approved. The CodeBuddy plugin will inject it automatically in the next session or prompt.`);
      await loadCodingJob();
    } catch (error) {
      const message = error instanceof Error ? error.message : "The CodeBuddy job could not be queued.";
      setRunError(message);
      announce(message);
    } finally {
      setDispatching(false);
    }
  };

  return (
    <section className="surface agents-surface" aria-labelledby="agents-title">
      <PageHeader
        title="A team with boundaries, not personalities."
        description="The objective is the only editable agent input. Agent roles below reflect the deployed runtime contract and are intentionally read-only."
        action={<button className="button button-acid" type="button" disabled={running} onClick={startAgents}>{running ? "Agents working…" : "Prepare handoff"}</button>}
      />
      <section className="runtime-console" aria-labelledby="runtime-title">
        <div className="runtime-command">
          <div><span>TWO-PHASE AGENT RUNTIME</span><h2 id="runtime-title">A persisted lifecycle, not an animation.</h2><p>Planner → evidence + conflict in parallel → grounded handoff → human approval → CodeBuddy plugin → result verifier → safeguard proposal.</p></div>
          <label><span>REAL INPUT · SENT TO GLM</span><textarea value={objective} onChange={(event) => setObjective(event.target.value)} maxLength={8000} rows={3} /></label>
          <button className="button button-ink" type="button" disabled={running || !objective.trim()} onClick={startAgents}>{running ? "Running four planning calls…" : "Prepare CodeBuddy handoff"}</button>
        </div>
        {runError ? <p className="runtime-error" role="alert">{runError}</p> : null}
        {realRun ? (
          <div className="runtime-ledger">
            <div className="runtime-run-head"><span>RUN {realRun.id.slice(0, 8)}</span><strong>{realRun.status}</strong><small>{realRun.model}</small></div>
            <ol>
              {realRun.steps.map((step, index) => (
                <li key={step.id} className={`runtime-step is-${step.status}`}>
                  <span>{String(index + 1).padStart(2, "0")}</span>
                  <div><strong>{step.stepName}</strong><p>{step.detail}</p><small>{step.model ?? realRun.model} · {step.status}</small></div>
                  <details><summary>Inspect handoff</summary><pre>{JSON.stringify(step.outputJson ?? { error: step.error, input: step.inputJson }, null, 2)}</pre></details>
                </li>
              ))}
            </ol>
          </div>
        ) : <div className="runtime-empty">No LLM-backed run yet. Configure the private LLM environment variables, then prepare a handoff.</div>}
      </section>
      <section className="codebuddy-execution" aria-labelledby="codebuddy-execution-title">
        <div className="execution-gate">
          <div>
            <span>HUMAN EXECUTION GATE</span>
            <h2 id="codebuddy-execution-title">Approve the grounded handoff for CodeBuddy.</h2>
            <p>The CodeBuddy plugin automatically injects approved work and promoted safeguards, then sends bounded edit, command, Git, and result evidence back. The website never controls your IDE directly.</p>
          </div>
          <button className="go-button execution-button" type="button" disabled={!realRun || realRun.status !== "awaiting_approval" || dispatching || ["queued", "claimed", "running"].includes(codingJob?.status ?? "")} onClick={dispatchToCodeBuddy}>
            <span>{dispatching ? "…" : "GO"}</span>{dispatching ? "Approving handoff…" : "Approve for CodeBuddy"}
          </button>
        </div>
        {codingJob ? (
          <div className="execution-ledger" aria-live="polite">
            <div className="execution-head">
              <div><span>JOB {codingJob.id.slice(0, 8)}</span><strong>{codingJob.status}</strong></div>
              <small>{codingJob.runnerId ? `Adapter ${codingJob.runnerId}` : "Waiting for the CodeBuddy plugin"}{codingJob.codebuddySessionId ? ` · Session ${codingJob.codebuddySessionId.slice(0, 8)}` : ""}</small>
            </div>
            {codingJob.error ? <p className="runtime-error" role="alert">{codingJob.error}</p> : null}
            <ol className="execution-events">
              {codingJob.events.slice(-18).map((event) => (
                <li key={event.id}><time>{new Intl.DateTimeFormat(undefined, { hour: "2-digit", minute: "2-digit", second: "2-digit" }).format(new Date(event.createdAt))}</time><span>{event.eventType}</span><strong>{event.label}</strong></li>
              ))}
            </ol>
            {codingJob.resultSummary ? <details className="execution-result"><summary>Inspect CodeBuddy result</summary><p>{codingJob.resultSummary}</p><pre>{JSON.stringify(codingJob.metadataJson, null, 2)}</pre></details> : null}
          </div>
        ) : <div className="runtime-empty execution-empty">No approved CodeBuddy handoff yet. Prepare the plan, inspect its evidence and handoff, then approve it above.</div>}
      </section>
      <div className="agent-workbench">
        <section className="agent-roster" aria-label="Configured agents">
          <div className="workbench-heading"><h2>Deployed runtime roles</h2><span>{agentDefinitions.length} READ-ONLY</span></div>
          {agentDefinitions.map((agent) => (
            <button className={`agent-roster-row ${activeId === agent.id ? "is-active" : ""}`} type="button" key={agent.id} onClick={() => setActiveId(agent.id)}>
              <span className="agent-mark" aria-hidden="true">{agent.mark}</span>
              <span><strong>{agent.name}</strong><small>{agent.boundary}</small></span>
            </button>
          ))}
        </section>

        <section className="handoff-map" aria-labelledby="handoff-title">
          <div className="workbench-heading"><h2 id="handoff-title">Runtime architecture</h2><TruthBadge tone="live">DEPLOYED CONTRACT</TruthBadge></div>
          <div className="handoff-start"><span>TRIGGER</span><strong>Meeting signal or builder objective</strong></div>
          <div className="handoff-lanes">
            {agentDefinitions.map((agent, index) => (
              <button type="button" className={`handoff-node ${activeId === agent.id ? "is-active" : ""}`} key={agent.id} onClick={() => setActiveId(agent.id)}>
                <span aria-hidden="true">{agent.mark}</span><div><strong>{agent.name}</strong><small>{index === 0 ? "Decomposes" : index === 1 ? "Grounds" : index === 2 ? "Challenges" : index === 3 ? "Drafts" : index === 4 ? "Checks result" : "Proposes rule"}</small></div><em>{index < agentDefinitions.length - 1 ? "HAND OFF" : "RETURN"}</em>
              </button>
            ))}
          </div>
          <div className="handoff-gate"><span>APPROVAL + CODEBUDDY</span><p>After the handoff agent, a human approves. CodeBuddy acts in its normal UI; only its captured result unlocks verification and learning.</p></div>
        </section>

        <section className="agent-contract" aria-labelledby="agent-contract-title">
          <div className="workbench-heading"><h2 id="agent-contract-title">Selected role</h2><TruthBadge tone="live">READ-ONLY RUNTIME</TruthBadge></div>
          <h3>{activeAgent.name}</h3>
          <p className="agent-contract-summary">{activeAgent.responsibility}</p>
          <dl>
            <div><dt>Trigger</dt><dd>{activeAgent.trigger}</dd></div>
            <div><dt>Tools</dt><dd>{activeAgent.tools.join(" · ")}</dd></div>
            <div><dt>Approval boundary</dt><dd>{activeAgent.boundary}</dd></div>
          </dl>
          <p className="agent-contract-note">This matches the current application code. Runtime prompt editing is not available in this demo, so no fake Save control is shown.</p>
        </section>
      </div>
    </section>
  );
}

function SafeguardsSurface({ announce, systemStatus }: { announce: (message: string) => void; systemStatus: SystemStatus | null }) {
  const [policy, setPolicy] = useState<{
    version: string;
    title: string;
    ruleText: string;
    status: string;
    sourceIncident: string | null;
  } | null>(null);
  const promoted = policy?.status === "promoted";
  const [reviewedSource, setReviewedSource] = useState(false);
  const [confirmedScope, setConfirmedScope] = useState(false);
  const [promoting, setPromoting] = useState(false);
  const [evaluation, setEvaluation] = useState<{
    results: Array<{ name: string; passed: boolean }>;
    baselineResults: Array<{ name: string; passed: boolean }>;
  } | null>(null);

  useEffect(() => {
    fetch("/api/policies/current")
      .then((response) => response.json())
      .then((data) => setPolicy(data.policy ?? null))
      .catch(() => {});
    fetch("/api/agent-runs/current/verify", { method: "POST" })
      .then((response) => response.json())
      .then((data) => {
        if (data.results) setEvaluation({ results: data.results, baselineResults: data.baselineResults ?? [] });
      })
      .catch(() => {});
  }, []);

  const promote = async () => {
    if (!reviewedSource || !confirmedScope) return;
    setPromoting(true);
    try {
      const response = await fetch("/api/policies/current/promote", { method: "POST" });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "Promotion could not be saved right now.");
      if (data.policy) {
        setPolicy(data.policy);
        announce(`Safeguard promoted to policy v${data.policy.version} with an audit event.`);
      }
    } catch (error) {
      announce(error instanceof Error ? error.message : "Promotion could not be saved right now.");
    } finally {
      setPromoting(false);
    }
  };

  return (
    <section className="surface safeguards-surface" aria-labelledby="safeguards-title">
      <PageHeader
        title="Show exactly how the system gets better."
        description="BuildTwin never calls vague memory “learning.” A correction must become a test, beat the current policy in replay, and earn human promotion."
        action={<span className="version-badge">POLICY v{policy?.version ?? "0.8.3"}</span>}
      />
      <div className="surface-truth-note">
        <TruthBadge tone="live">DB-BACKED STATE</TruthBadge>
        <p>The candidate, promotion action and audit event are persisted. The incident story, commit reference, six replay cases and cross-tool export targets below are prepared demo material—not arbitrary generated tests or shipped Codex/Claude adapters.</p>
      </div>
      <div className="learning-pipeline" aria-label="Safeguard promotion stages">
        {[{ mark: "01", title: "Demo correction", detail: "Prepared incident scenario" }, { mark: "02", title: "Prepared replay", detail: "6 deterministic cases" }, { mark: "03", title: "Stored result", detail: "Candidate prevents 6 of 6" }, { mark: "04", title: promoted ? "Promoted" : "Human approval", detail: promoted ? `Policy v${policy?.version} persisted` : "Real approval waiting" }].map((step, index) => (
          <div className={`pipeline-step ${index < 3 || promoted ? "is-complete" : "is-current"}`} key={step.mark}><span>{step.mark}</span><strong>{step.title}</strong><p>{step.detail}</p></div>
        ))}
      </div>
      <div className="safeguard-workbench">
        <section className="candidate-detail">
          <div className="candidate-title"><div><span className="tape-label">CANDIDATE SG-07</span><h2>{policy?.title ?? "Require tenant membership before workspace access"}</h2></div><span className={`candidate-state ${promoted ? "is-promoted" : ""}`}>{promoted ? "PROMOTED" : "READY FOR REVIEW"}</span></div>
          <p className="candidate-rule">{policy?.ruleText ?? "Before any workspace read or mutation, resolve the authenticated user\u2019s active membership for that workspace. Reject absent, disabled, or cross-tenant membership."}</p>
          <div className="provenance-strip"><div><span>STORED SOURCE</span><strong>{policy?.sourceIncident ?? "Demo incident 04"}</strong></div><div><span>DEMO EVIDENCE</span><strong>Prepared commit</strong></div><div><span>DEMO SCOPE</span><strong>Workspace routes</strong></div><div><span>UI CONCEPT</span><strong>Rollback control</strong></div></div>
          <h3>Prepared replay evaluation</h3>
          <div className="evaluation-table" role="table" aria-label="Safeguard replay evaluation">
            <div role="row" className="table-header"><span role="columnheader">Test set</span><span role="columnheader">Before safeguard</span><span role="columnheader">With safeguard</span></div>
            {(evaluation?.results ?? []).map((result, index) => {
              const baseline = evaluation?.baselineResults[index];
              return (
                <div role="row" key={result.name}>
                  <strong role="cell">{result.name}</strong>
                  <span role="cell" className={baseline?.passed ? "pass" : "fail"}>{baseline?.passed ? "PASS" : "FAIL"}</span>
                  <span role="cell" className={result.passed ? "pass" : "fail"}>{result.passed ? "PASS" : "FAIL"}</span>
                </div>
              );
            })}
          </div>
        </section>
        <aside className="promotion-panel">
          <h2>Promotion gate</h2>
          <p>These confirmations gate the real promotion request. Promotion writes the policy status and an audit event to Supabase.</p>
          <label className="approval-check"><input name="reviewed-source" type="checkbox" checked={reviewedSource} onChange={(event) => setReviewedSource(event.target.checked)} disabled={promoted || promoting} /><span>I reviewed the prepared source scenario</span></label>
          <label className="approval-check"><input name="confirmed-scope" type="checkbox" checked={confirmedScope} onChange={(event) => setConfirmedScope(event.target.checked)} disabled={promoted || promoting} /><span>I confirm this safeguard’s scope</span></label>
          <div className="portable-targets"><span>PLANNED EXPORT TARGETS · NOT SHIPPED</span><div><i>CB</i><strong>CodeBuddy policy injection is implemented</strong></div><div><i>CX</i><strong>Codex skill export is a scaffold</strong></div><div><i>CC</i><strong>Claude Code rule export is a scaffold</strong></div></div>
          <button className="go-button promote-button" type="button" disabled={promoted || promoting || !reviewedSource || !confirmedScope} onClick={promote}><span>{promoted ? "OK" : promoting ? "…" : "GO"}</span>{promoted ? "Safeguard promoted" : promoting ? "Saving promotion…" : "Promote and write audit event"}</button>
          {!promoted && (!reviewedSource || !confirmedScope) ? <p className="promotion-helper">Complete both confirmations to enable the persisted promotion.</p> : null}
        </aside>
      </div>
      <section className="audit-ledger" aria-labelledby="audit-ledger-title">
        <div><h2 id="audit-ledger-title">Persisted audit history</h2><span>{systemStatus?.safeguards.auditCount ?? 0} ACCOUNT-SCOPED EVENTS</span></div>
        {systemStatus?.safeguards.recentAudit.length ? (
          <ol>
            {systemStatus.safeguards.recentAudit.map((event) => (
              <li key={event.id}><time>{new Date(event.createdAt).toLocaleString()}</time><strong>{event.action}</strong><span>{event.actor}{event.target ? ` · ${event.target}` : ""}</span><p>{event.detail || "Persisted without additional detail."}</p></li>
            ))}
          </ol>
        ) : <p className="audit-empty">No audit events yet. Asking the Overlay, approving a decision/job, or promoting a safeguard creates one.</p>}
      </section>
    </section>
  );
}

function OverlaySurface({ announce, systemStatus }: { announce: (message: string) => void; systemStatus: SystemStatus | null }) {
  const [question, setQuestion] = useState("Why isn’t workspace sharing simple?");
  const [answer, setAnswer] = useState<NotebookAnswer | null>(null);
  const [asking, setAsking] = useState(false);
  const [listening, setListening] = useState(false);
  const [error, setError] = useState("");
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);

  useEffect(() => () => recognitionRef.current?.stop(), []);

  const askNotebook = async () => {
    setAsking(true);
    setError("");
    try {
      const response = await fetch("/api/assistant/ask", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ question }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "BuildTwin could not answer from the notebook.");
      setAnswer(data);
      announce(`Grounded answer ready with ${data.citations.length} verified citation${data.citations.length === 1 ? "" : "s"}.`);
    } catch (caught) {
      const message = caught instanceof Error ? caught.message : "BuildTwin could not answer from the notebook.";
      setError(message);
      announce(message);
    } finally {
      setAsking(false);
    }
  };

  const toggleMicrophone = () => {
    if (listening) {
      recognitionRef.current?.stop();
      return;
    }
    const Constructor = window.SpeechRecognition ?? window.webkitSpeechRecognition;
    if (!Constructor) {
      const message = "Live speech recognition is not available in this browser. Type the question instead.";
      setError(message);
      announce(message);
      return;
    }
    const recognition = new Constructor();
    recognition.continuous = false;
    recognition.interimResults = true;
    recognition.lang = "en-SG";
    recognition.onresult = (event) => {
      let transcript = "";
      for (let index = 0; index < event.results.length; index += 1) transcript += event.results[index][0]?.transcript ?? "";
      if (transcript.trim()) setQuestion(transcript.trim());
    };
    recognition.onerror = (event) => {
      setError(`Microphone capture stopped: ${event.error}. You can type the question instead.`);
      setListening(false);
    };
    recognition.onend = () => setListening(false);
    recognitionRef.current = recognition;
    setError("");
    setListening(true);
    recognition.start();
  };

  return (
    <section className="surface overlay-surface" aria-labelledby="overlay-title">
      <PageHeader
        title="A grounded answer, without leaving the conversation."
        description="The overlay listens only when you say so, retrieves from approved sources, and keeps citations and decisions within reach."
        action={<button className="button button-acid" type="button" disabled={asking || !question.trim()} onClick={askNotebook}>{asking ? "Searching memory…" : "Ask BuildTwin"}</button>}
      />
      <div className="overlay-layout">
        <section className="meeting-stage" aria-label="Overlay meeting preview">
          <div className="meeting-chrome"><span>Orbit Notes · Product planning</span><TruthBadge tone="staged">STAGED BACKDROP</TruthBadge></div>
          <div className="meeting-people"><div><span>MA</span><strong>Maya</strong></div><div><span>EL</span><strong>Eli</strong></div><div><span>YS</span><strong>You</strong></div></div>
          <div className="overlay-window">
            <div className="overlay-live"><AudioWave quiet={!listening && !asking} /><span>{listening ? "Listening to your microphone" : asking ? "Retrieving the product notebook" : answer ? `Grounded by ${answer.model}` : "Ready for a product question"}</span><time>{new Intl.DateTimeFormat(undefined, { hour: "2-digit", minute: "2-digit" }).format(new Date())}</time></div>
            <label className="overlay-question"><span>Ask about what you built</span><textarea value={question} onChange={(event) => setQuestion(event.target.value)} rows={3} maxLength={4000} /></label>
            {error ? <p className="overlay-error" role="alert">{error}</p> : null}
            {answer ? <>
              <p className="overlay-grounded-answer">{answer.answer}</p>
              <div className="overlay-citations">{answer.citations.map((citation) => <a key={citation.id} href={citation.uri} target="_blank" rel="noreferrer" className={citation.isStale ? "stale" : ""}>{citation.label}</a>)}</div>
              {answer.conflicts.length ? <div className="overlay-conflicts"><span>CONFLICTS FOUND</span>{answer.conflicts.map((conflict) => <p key={conflict}>{conflict}</p>)}</div> : null}
              {answer.suggestedPrompt ? <div className="overlay-decision"><span>GROUNDED NEXT PROMPT</span><strong>{answer.suggestedPrompt}</strong><button type="button" onClick={() => navigator.clipboard.writeText(answer.suggestedPrompt).then(() => announce("Grounded prompt copied."))}>Copy prompt</button></div> : null}
            </> : <p className="overlay-grounded-answer is-empty">Speak or type a question. BuildTwin will answer from connected platform evidence, coding sessions, approved decisions, completed jobs, and promoted safeguards.</p>}
          </div>
        </section>
        <aside className="overlay-controls">
          <h2>Capture & retrieval</h2>
          <button className={`microphone-action ${listening ? "is-live" : ""}`} type="button" onClick={toggleMicrophone}><AudioWave quiet={!listening} /><span><strong>{listening ? "Stop listening" : "Speak a question"}</strong><small>{listening ? "Microphone capture is visible and active" : "Uses browser speech recognition with permission"}</small></span></button>
          <div className="control-row"><div><strong>Computer audio</strong><small>Requires a desktop companion; not active in this web demo</small></div><span className="control-unavailable">OFF</span></div>
          <div className="control-row"><div><strong>Product notebook</strong><small>{systemStatus ? `${systemStatus.overlay.evidenceCount} stored evidence records available to the GLM retrieval route` : "Checking the stored evidence ledger…"}</small></div><span className={systemStatus?.overlay.configured ? "control-connected" : "control-unavailable"}>{systemStatus?.overlay.configured ? "LIVE" : "CHECK"}</span></div>
          <button className="button button-ink overlay-ask" type="button" disabled={asking || !question.trim()} onClick={askNotebook}>{asking ? "Searching connected memory…" : "Answer with citations"}</button>
          <div className="privacy-note"><strong>Capture is explicit.</strong><p>BuildTwin starts the microphone only after you press the button. Computer audio is truthfully disabled until the desktop companion ships.</p></div>
        </aside>
      </div>
    </section>
  );
}

function CompanionOverlay({ open, setOpen, listening, setListening }: { open: boolean; setOpen: (open: boolean) => void; listening: boolean; setListening: (listening: boolean) => void }) {
  if (!open) {
    return (
      <button className="overlay-dock" type="button" onClick={() => setOpen(true)} aria-label="Open BuildTwin overlay">
        <span className="mini-brand">BT</span><AudioWave quiet /><span><strong>Companion preview</strong><small>Staged UI · open with ⌘ ⇧ B</small></span><i />
      </button>
    );
  }
  return (
    <aside className="companion-overlay" aria-label="BuildTwin companion overlay">
      <div className="companion-top"><span className="mini-brand">BT</span><strong>{listening ? "Staged companion preview" : "Preview paused"}</strong><button type="button" onClick={() => setOpen(false)} aria-label="Minimize overlay"><span /></button></div>
      <div className="companion-signal"><AudioWave quiet={!listening} /><div><span>STAGED QUESTION</span><strong>Who can edit shared workspaces?</strong></div></div>
      <div className="companion-answer"><p>The current code supports one owner. I found one stale document and one missing roles decision.</p><div><span>3 illustrative citations</span><span>Decision preview only</span></div></div>
      <button className={`capture-button ${listening ? "is-live" : ""}`} type="button" onClick={() => setListening(!listening)}>{listening ? "Pause preview" : "Resume preview"}</button>
    </aside>
  );
}

export default function BuildTwinConsole({ userEmail }: { userEmail: string }) {
  const [surface, setSurface] = useState<Surface>("live");
  const [overlayOpen, setOverlayOpen] = useState(false);
  const [listening, setListening] = useState(true);
  const [toast, setToast] = useState("");
  const [systemStatus, setSystemStatus] = useState<SystemStatus | null>(null);
  const [microphoneSupported, setMicrophoneSupported] = useState<boolean | null>(null);
  const toastTimer = useRef<number | null>(null);

  const refreshSystemStatus = useCallback(() => {
    fetch("/api/system-status", { cache: "no-store" })
      .then((response) => response.ok ? response.json() : Promise.reject(new Error("Could not load system status")))
      .then((data) => setSystemStatus(data))
      .catch(() => setSystemStatus(null));
  }, []);

  const announce = (message: string) => {
    if (toastTimer.current) window.clearTimeout(toastTimer.current);
    setToast(message);
    toastTimer.current = window.setTimeout(() => setToast(""), 3600);
    window.setTimeout(refreshSystemStatus, 250);
  };

  useEffect(() => {
    refreshSystemStatus();
    setMicrophoneSupported(Boolean(window.SpeechRecognition ?? window.webkitSpeechRecognition));
  }, [refreshSystemStatus]);

  useEffect(() => () => {
    if (toastTimer.current) window.clearTimeout(toastTimer.current);
  }, []);

  useEffect(() => {
    const syncFromHash = () => {
      const candidate = window.location.hash.slice(1) as Surface;
      if (navigation.some((item) => item.id === candidate)) setSurface(candidate);
    };
    syncFromHash();
    window.addEventListener("hashchange", syncFromHash);
    return () => window.removeEventListener("hashchange", syncFromHash);
  }, []);

  const navigate = (next: Surface) => {
    setSurface(next);
    window.history.replaceState(null, "", `#${next}`);
    window.requestAnimationFrame(() => document.querySelector<HTMLElement>("#main-content")?.focus());
  };

  const initials = userEmail
    .split("@")[0]
    .split(/[._-]/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join("") || "BT";

  return (
    <div className="console-shell">
      <a className="skip-link" href="#main-content">Skip to main content</a>
      <aside className="nav-rail">
        <button className="brand" type="button" onClick={() => navigate("live")} aria-label="BuildTwin live command center"><span aria-hidden="true">BT</span><strong>BuildTwin</strong></button>
        <nav aria-label="Primary navigation">
          {navigation.map((item) => (
            <button className={surface === item.id ? "is-active" : ""} type="button" key={item.id} aria-current={surface === item.id ? "page" : undefined} onClick={() => navigate(item.id)}>
              <span className="nav-mark" aria-hidden="true">{item.mark}</span><span>{item.label}</span>
            </button>
          ))}
        </nav>
        <div className="rail-foot"><span className="workspace-avatar">BT</span><div><strong>BuildTwin demo</strong><small>Supabase workspace</small></div></div>
      </aside>

      <div className="console-main">
        <header className="console-topbar">
          <div><span className="project-signal"><i /> DEMO CONTROL PLANE</span><strong>Implementation status visible</strong></div>
          <div className="topbar-actions">
            <span className="privacy-state"><i /> Supabase session active</span>
            <button type="button" aria-label="Preview companion overlay" onClick={() => setOverlayOpen(true)}>Preview companion <kbd>⌘&nbsp;⇧&nbsp;B</kbd></button>
            <form action={signOut} className="account-menu">
              <span className="user-avatar" aria-hidden="true">{initials}</span>
              <span className="account-copy"><strong>{userEmail}</strong><small>Authenticated room</small></span>
              <button type="submit">Sign out</button>
            </form>
          </div>
        </header>
        <DemoIntegrityPanel status={systemStatus} microphoneSupported={microphoneSupported} onNavigate={navigate} />
        <main id="main-content" tabIndex={-1}>
          {surface === "live" ? <LiveSurface announce={announce} /> : null}
          {surface === "connections" ? <ConnectionsSurface announce={announce} /> : null}
          {surface === "agents" ? <AgentsSurface announce={announce} /> : null}
          {surface === "safeguards" ? <SafeguardsSurface announce={announce} systemStatus={systemStatus} /> : null}
          {surface === "overlay" ? <OverlaySurface announce={announce} systemStatus={systemStatus} /> : null}
        </main>
      </div>

      <CompanionOverlay open={overlayOpen} setOpen={setOverlayOpen} listening={listening} setListening={setListening} />
      <div className={`toast ${toast ? "is-visible" : ""}`} role="status" aria-live="polite">{toast}</div>
    </div>
  );
}
