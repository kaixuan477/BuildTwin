import type { Metadata } from "next";
import Link from "next/link";
import LoginForm from "./login-form";

export const metadata: Metadata = { title: "Sign in — BuildTwin" };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { error } = await searchParams;
  return (
    <main className="auth-shell">
      <section className="auth-stage">
        <Link className="auth-brand" href="/" aria-label="BuildTwin home"><span>BT</span><strong>BuildTwin</strong></Link>
        <div className="auth-story">
          <h1>Keep the context<br />between conversations<br />and code.</h1>
          <p>One signed-in control plane for decisions, evidence, agent runs, and the safeguards your coding tools can reuse.</p>
          <ol className="auth-cue-list">
            <li><span>01</span><div><strong>Observe outside the IDE</strong><small>Meetings, documents, and prior AI sessions.</small></div></li>
            <li><span>02</span><div><strong>Resolve before building</strong><small>Cited decisions and explicit human checkpoints.</small></div></li>
            <li><span>03</span><div><strong>Improve with proof</strong><small>Replay-tested safeguards, versioned and auditable.</small></div></li>
          </ol>
        </div>
        <aside className="auth-checkpoint">
          <div><span>SECURE CHECKPOINT</span><strong>Enter your product room</strong><p>Supabase manages your session. BuildTwin scopes every stored record to your account.</p></div>
          {error ? <p className="auth-feedback is-error" role="alert">{error}</p> : null}
          <LoginForm />
        </aside>
      </section>
    </main>
  );
}
