// ---------------------------------------------------------------------------
// Profile + auth server actions powering /settings/account, /settings/
// timezone, and the password / email change flows.
//
//   updateProfile         — write display_name + timezone to the profile row.
//   updateAuthEmail       — change the email. Takes effect at once while Supabase's
//                           "Confirm email" is off; with it on, a link is sent first.
//   updateAuthPassword    — change the password at once.
// Both ask for the current password, so an unlocked phone isn't enough to take over
// an account.
//
// All three actions return a tagged state object so the calling client
// component can show inline success / error messages without re-routing.
// ---------------------------------------------------------------------------

"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";

import { LEAKED_PASSWORD, isLeakedPassword } from "@/lib/auth/leaked-password";
import { checkPassword } from "@/lib/supabase/check-password";
import { createClient } from "@/lib/supabase/server";

// Permissive: matches IANA TZ names ("America/New_York", "Etc/UTC",
// etc) without locking us to a hard-coded allowlist. If the user
// types garbage, date math falls back to UTC behavior — same lenient
// validation the onboarding action uses.
const TZ_NAME_RE = /^[A-Za-z][A-Za-z0-9_+\-/]{0,99}$/;

export type UpdateProfileState =
  | { error: string }
  | { ok: true; message: string }
  | null;

export async function updateProfile(
  _prev: UpdateProfileState,
  formData: FormData
): Promise<UpdateProfileState> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  // Fields are optional per-call — only update what was submitted.
  // We use formData.has(name) (rather than reading the empty string)
  // so the action handles "this page only updates one of them"
  // cleanly: omitted = no change, explicitly cleared = save as empty.
  const update: Record<string, string | null> = {};

  if (formData.has("timezone")) {
    const tz = String(formData.get("timezone") ?? "").trim();
    if (!tz || !TZ_NAME_RE.test(tz)) {
      return { error: "Please pick a valid timezone." };
    }
    update.timezone = tz;
  }

  if (formData.has("displayName")) {
    const raw = String(formData.get("displayName") ?? "").trim();
    if (raw.length > 80) {
      return { error: "Display name is too long (max 80)." };
    }
    // Empty string → null so we don't pollute the column with "".
    update.display_name = raw.length === 0 ? null : raw;
  }

  if (formData.has("username")) {
    const raw = String(formData.get("username") ?? "").trim();
    if (raw.length === 0) {
      update.username = null;
    } else if (!/^[a-zA-Z0-9_.]{3,30}$/.test(raw)) {
      return {
        error:
          "Username must be 3–30 characters: letters, numbers, dot or underscore.",
      };
    } else {
      update.username = raw;
    }
  }

  if (Object.keys(update).length === 0) {
    return { error: "Nothing to update." };
  }

  const { error } = await supabase
    .from("profiles")
    .update(update)
    .eq("id", user.id);
  if (error) {
    // Unique-violation on the username index → friendly message.
    if (error.code === "23505") {
      return { error: "That username is already taken." };
    }
    return { error: error.message };
  }

  // The TimeChip in the header reads from the profile. Revalidate so
  // it picks up the new TZ on the next render.
  revalidatePath("/");
  revalidatePath("/settings");
  revalidatePath("/settings/account");
  revalidatePath("/settings/timezone");
  return { ok: true, message: "Saved." };
}

// ---------------------------------------------------------------------------

export type UpdateAuthEmailState =
  | { error: string }
  | { ok: true; message: string }
  | null;

export async function updateAuthEmail(
  _prev: UpdateAuthEmailState,
  formData: FormData
): Promise<UpdateAuthEmailState> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const email = String(formData.get("email") ?? "").trim();
  if (!email || !email.includes("@")) {
    return { error: "Enter a valid email address." };
  }
  if (email === user.email) {
    return { error: "That's your current email." };
  }

  const wrong = await checkPassword(user.email ?? "", String(formData.get("current") ?? ""));
  if (wrong) return { error: wrong };

  const { data, error } = await supabase.auth.updateUser({ email });
  if (error) return { error: error.message };
  if (data.user?.email?.toLowerCase() === email.toLowerCase()) {
    return { ok: true, message: "Email changed. Use it next time you log in." };
  }

  return {
    ok: true,
    message:
      "Check your inbox at the new address — we sent a confirmation link.",
  };
}

// ---------------------------------------------------------------------------

export type UpdateAuthPasswordState =
  | { error: string }
  | { ok: true; message: string }
  | null;

export async function updateAuthPassword(
  _prev: UpdateAuthPasswordState,
  formData: FormData
): Promise<UpdateAuthPasswordState> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const password = String(formData.get("password") ?? "");
  const confirm = String(formData.get("confirm") ?? "");

  // The same minimum as sign-up.
  if (password.length < 8) {
    return { error: "Password must be at least 8 characters." };
  }
  if (password !== confirm) {
    return { error: "Passwords don't match." };
  }

  const current = String(formData.get("current") ?? "");
  const wrong = await checkPassword(user.email ?? "", current);
  if (wrong) return { error: wrong };
  if (await isLeakedPassword(password)) return { error: LEAKED_PASSWORD };

  // Sent along so Supabase's own "Require current password" setting can be on.
  const { error } = await supabase.auth.updateUser({ password, current_password: current });
  if (error) return { error: error.message };

  return { ok: true, message: "Password updated." };
}
