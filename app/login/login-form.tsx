"use client";

import { useActionState, useState } from "react";
import { signIn, signUp, type AuthState } from "../auth/actions";

const initialState: AuthState = {};

export default function LoginForm() {
  const [mode, setMode] = useState<"signin" | "signup">("signin");
  const action = mode === "signin" ? signIn : signUp;
  const [state, formAction, pending] = useActionState(action, initialState);

  return (
    <div className="auth-panel">
      <div className="auth-mode" aria-label="Account action">
        <button type="button" className={mode === "signin" ? "is-active" : ""} onClick={() => setMode("signin")}>Sign in</button>
        <button type="button" className={mode === "signup" ? "is-active" : ""} onClick={() => setMode("signup")}>Create account</button>
      </div>
      <form action={formAction} className="auth-form">
        <label>
          <span>Email</span>
          <input name="email" type="email" autoComplete="email" inputMode="email" required placeholder="you@company.com" />
        </label>
        <label>
          <span>Password</span>
          <input name="password" type="password" autoComplete={mode === "signin" ? "current-password" : "new-password"} minLength={8} required placeholder="At least 8 characters" />
        </label>
        {state.error ? <p className="auth-feedback is-error" role="alert">{state.error}</p> : null}
        {state.message ? <p className="auth-feedback" role="status">{state.message}</p> : null}
        <button className="auth-submit" type="submit" disabled={pending}>
          <span aria-hidden="true">GO</span>
          {pending ? "Checking account…" : mode === "signin" ? "Enter control plane" : "Create BuildTwin account"}
        </button>
      </form>
      <p className="auth-trust">Your product evidence is isolated to your authenticated account. Coding-tool ingestion uses a separate revocable token.</p>
    </div>
  );
}
