import { createClient } from "@supabase/supabase-js";

/** Checks someone's current password without touching their session. Returns what to
 *  tell them, or null when it's right. */
export async function checkPassword(email: string, password: string): Promise<string | null> {
  if (!password) return "Enter your current password.";
  const auth = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } }
  ).auth;
  const { error } = await auth.signInWithPassword({ email, password });
  if (!error) {
    // End only the extra session this check opened.
    await auth.signOut({ scope: "local" });
    return null;
  }
  if (error.code === "invalid_credentials") return "That isn't your current password.";
  if (error.status === 429) return "Too many tries. Wait a few minutes, then try again.";
  return "Couldn't check your password. Try again.";
}
