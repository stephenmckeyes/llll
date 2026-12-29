"use server";

// ---------------------------------------------------------------------------
// What the caller has (migration 0123): gear, certificates, and their step in the
// skills that have steps. All private to them. Rules: lib/domain/kit.ts, steps.ts.
//
// NOTE: "use server" — only async functions may be exported.
// ---------------------------------------------------------------------------

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";

import { OTHER, byExpiry, cleanGear, isCertificateKind, type Certificate } from "@/lib/domain/kit";
import { STEP_COUNT, cleanSteps, stepSkillFor, type MySteps } from "@/lib/domain/steps";
import { createClient } from "@/lib/supabase/server";

type Result = { ok: true } | { error: string };

async function authed() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  return { supabase, user };
}

// ---- Gear ------------------------------------------------------------------------

export async function getMyGear(): Promise<string[]> {
  const { supabase, user } = await authed();
  const { data, error } = await supabase.from("user_gear").select("items").eq("user_id", user.id).maybeSingle();
  if (error) console.error("user_gear failed:", error.message);
  return cleanGear(data?.items);
}

/** Tick or untick one thing. Read first, so ticking on two pages never loses one. */
export async function setGear(key: string, have: boolean): Promise<Result> {
  if (cleanGear([key]).length === 0) return { error: "That isn't on the gear list." };
  const { supabase, user } = await authed();
  const { data, error } = await supabase.from("user_gear").select("items").eq("user_id", user.id).maybeSingle();
  if (error) return { error: "Couldn't save that. Try again." };
  const rest = cleanGear(data?.items).filter((k) => k !== key);
  const { error: failed } = await supabase
    .from("user_gear")
    .upsert({ user_id: user.id, items: have ? [...rest, key] : rest, updated_at: new Date().toISOString() });
  if (failed) return { error: "Couldn't save that. Try again." };
  revalidatePath("/adventures");
  return { ok: true };
}

// ---- Certificates ------------------------------------------------------------------

export async function getMyCertificates(): Promise<Certificate[]> {
  const { supabase, user } = await authed();
  const { data, error } = await supabase
    .from("certificates")
    .select("id, kind, name, earned_on, expires_on, dismissed")
    .eq("user_id", user.id);
  if (error) console.error("certificates failed:", error.message);
  return (data ?? [])
    .map((c) => ({
      id: c.id as string,
      kind: c.kind as string,
      name: c.name as string | null,
      earnedOn: c.earned_on as string | null,
      expiresOn: c.expires_on as string | null,
      dismissed: c.dismissed as boolean,
    }))
    .sort(byExpiry);
}

const day = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine((d) => !Number.isNaN(Date.parse(d)) && d >= "1950-01-01" && d <= "2150-01-01")
  .nullable();
const certificateSchema = z.object({
  kind: z.string().refine(isCertificateKind),
  name: z.string().transform((s) => s.trim().slice(0, 80)),
  earnedOn: day,
  expiresOn: day,
});
export type CertificateInput = z.input<typeof certificateSchema>;

/** Add one (id null) or change it. Changing it brings a dismissed reminder back. */
export async function saveCertificate(id: string | null, raw: CertificateInput): Promise<Result> {
  const { supabase, user } = await authed();
  const r = certificateSchema.safeParse(raw);
  if (!r.success) return { error: "Check the dates." };
  const v = r.data;
  if (v.kind === OTHER && !v.name) return { error: "Give it a name." };
  if (v.earnedOn && v.expiresOn && v.expiresOn < v.earnedOn) return { error: "It can't expire before you earned it." };
  const row = {
    kind: v.kind,
    name: v.kind === OTHER ? v.name : null,
    earned_on: v.earnedOn,
    expires_on: v.expiresOn,
    dismissed: false,
  };
  const { data, error } = id
    ? await supabase.from("certificates").update(row).eq("id", id).eq("user_id", user.id).select("id")
    : await supabase.from("certificates").insert({ ...row, user_id: user.id }).select("id");
  if (error)
    return {
      error: error.code === "23505" ? "You already have that one. Tap it to change its dates." : "Couldn't save that. Try again.",
    };
  if (!data?.length) return { error: "That certificate isn't there any more." };
  revalidatePath("/levels", "layout");
  return { ok: true };
}

export async function deleteCertificate(id: string): Promise<Result> {
  const { supabase, user } = await authed();
  const { error } = await supabase.from("certificates").delete().eq("id", id).eq("user_id", user.id);
  if (error) return { error: "Couldn't remove that. Try again." };
  revalidatePath("/levels", "layout");
  return { ok: true };
}

/** Stop reminding about this expiry date. */
export async function dismissCertificate(id: string): Promise<Result> {
  const { supabase, user } = await authed();
  const { error } = await supabase.from("certificates").update({ dismissed: true }).eq("id", id).eq("user_id", user.id);
  return error ? { error: "Couldn't save that. Try again." } : { ok: true };
}

// ---- Skills with steps ---------------------------------------------------------------

export async function getMySteps(): Promise<MySteps> {
  const { supabase, user } = await authed();
  const { data, error } = await supabase.from("skill_steps").select("skill, step").eq("user_id", user.id);
  if (error) console.error("skill_steps failed:", error.message);
  return cleanSteps(data ?? []);
}

/** null = not saying. */
export async function setStep(key: string, step: number | null): Promise<Result> {
  if (!stepSkillFor(key) || (step !== null && !(Number.isInteger(step) && step >= 1 && step <= STEP_COUNT)))
    return { error: "Pick one of the steps." };
  const { supabase, user } = await authed();
  const { error } =
    step === null
      ? await supabase.from("skill_steps").delete().eq("user_id", user.id).eq("skill", key)
      : await supabase
          .from("skill_steps")
          .upsert({ user_id: user.id, skill: key, step, updated_at: new Date().toISOString() });
  if (error) return { error: "Couldn't save that. Try again." };
  revalidatePath("/levels", "layout");
  return { ok: true };
}
