"use server";

import { redirect } from "next/navigation";
import { createSupabaseServerClient } from "../../lib/supabase/server";

export type AuthState = { error?: string; message?: string };

function formValue(formData: FormData, key: string) {
  return String(formData.get(key) ?? "").trim();
}

function authMessage(error: { message: string } | null) {
  if (!error) return undefined;
  if (/invalid login credentials/i.test(error.message)) return "Email or password is incorrect.";
  if (/email not confirmed/i.test(error.message)) return "Confirm your email before signing in.";
  return error.message;
}

export async function signIn(_state: AuthState, formData: FormData): Promise<AuthState> {
  const email = formValue(formData, "email");
  const password = formValue(formData, "password");
  if (!email || !password) return { error: "Enter both your email and password." };

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) return { error: authMessage(error) };
  redirect("/");
}

export async function signUp(_state: AuthState, formData: FormData): Promise<AuthState> {
  const email = formValue(formData, "email");
  const password = formValue(formData, "password");
  if (!email || password.length < 8) return { error: "Use a valid email and a password with at least 8 characters." };

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.auth.signUp({ email, password });
  if (error) return { error: authMessage(error) };
  if (!data.session) return { message: "Check your inbox to confirm your BuildTwin account." };
  redirect("/");
}

export async function signOut() {
  const supabase = await createSupabaseServerClient();
  await supabase.auth.signOut();
  redirect("/login");
}
