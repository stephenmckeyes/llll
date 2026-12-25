"use server";

// ---------------------------------------------------------------------------
// Push notifications (migration 0102): this device's subscription, which kinds
// you want, and a test. Sending happens in /api/push.
// NOTE: "use server" — only async functions may be exported.
// ---------------------------------------------------------------------------

import { redirect } from "next/navigation";

import { createClient } from "@/lib/supabase/server";

export type PushPrefs = {
  reminders: boolean;
  messages: boolean;
  social: boolean;
  reviews: boolean;
};

type Result = { ok: true } | { error: string };

const DEFAULTS: PushPrefs = { reminders: true, messages: true, social: true, reviews: true };

async function requireUser() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  return { supabase, user };
}

export async function getPushSettings(): Promise<{ publicKey: string | null; prefs: PushPrefs }> {
  const { supabase, user } = await requireUser();
  const [{ data: key }, { data: prefs }] = await Promise.all([
    supabase.rpc("get_push_public_key"),
    supabase
      .from("push_prefs")
      .select("reminders, messages, social, reviews")
      .eq("user_id", user.id)
      .maybeSingle(),
  ]);
  return {
    publicKey: (key as string | null) ?? null,
    prefs: (prefs as PushPrefs | null) ?? DEFAULTS,
  };
}

export async function savePushSubscription(sub: {
  endpoint: string;
  p256dh: string;
  auth: string;
}): Promise<Result> {
  const { supabase } = await requireUser();
  const { error } = await supabase.rpc("save_push_subscription", {
    p_endpoint: String(sub?.endpoint ?? ""),
    p_p256dh: String(sub?.p256dh ?? ""),
    p_auth: String(sub?.auth ?? ""),
  });
  return error ? { error: "This browser's notifications aren't supported." } : { ok: true };
}

export async function removePushSubscription(endpoint: string): Promise<Result> {
  const { supabase } = await requireUser();
  const { error } = await supabase
    .from("push_subscriptions")
    .delete()
    .eq("endpoint", String(endpoint));
  return error ? { error: "Couldn't turn notifications off. Try again." } : { ok: true };
}

export async function setPushPref(kind: keyof PushPrefs, on: boolean): Promise<Result> {
  if (!(kind in DEFAULTS)) return { error: "Unknown setting." };
  const { supabase, user } = await requireUser();
  const { error } = await supabase
    .from("push_prefs")
    .upsert({ user_id: user.id, [kind]: on === true }, { onConflict: "user_id" });
  return error ? { error: "Couldn't save that. Try again." } : { ok: true };
}

export async function sendTestPush(): Promise<Result> {
  const { supabase } = await requireUser();
  const { error } = await supabase.rpc("send_test_push");
  return error ? { error: "Couldn't send a test. Try again." } : { ok: true };
}
