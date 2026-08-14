import { cache } from "react";
import { createSupabaseServerClient } from "./supabase/server";

export const getCurrentUser = cache(async () => {
  const supabase = await createSupabaseServerClient();
  const { data: { user }, error } = await supabase.auth.getUser();
  if (error) return null;
  return user;
});

export async function requireUser() {
  const user = await getCurrentUser();
  if (!user) throw new Error("UNAUTHENTICATED");
  return user;
}

export async function requireApiUser() {
  const user = await getCurrentUser();
  if (!user) {
    return { user: null, response: Response.json({ error: "Authentication required" }, { status: 401 }) } as const;
  }
  return { user, response: null } as const;
}

export function apiError(error: unknown) {
  const message = error instanceof Error ? error.message : "Unexpected error";
  const safeMessage = process.env.NODE_ENV === "production" ? "The request could not be completed." : message;
  return Response.json({ error: safeMessage }, { status: 500 });
}
