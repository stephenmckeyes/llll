"use server";

// ---------------------------------------------------------------------------
// Lifts behind strength levels (migration 0116). Private. The levels themselves
// are worked out in lib/domain/strength.ts, never stored.
// NOTE: "use server" — only async functions may be exported.
// ---------------------------------------------------------------------------

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";

import type { Lifts } from "@/lib/domain/abilities";
import { bodyWeightOn, liftFor, tooHeavy } from "@/lib/domain/strength";
import { createClient } from "@/lib/supabase/server";

type Result = { ok: true } | { error: string };
const FAILED = { error: "Couldn't save that. Try again." };

async function authed() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  return { supabase, user };
}

const setSchema = z.object({
  id: z.string(),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  lift: z.string(),
  reps: z.number().int().min(1),
  kg: z.number().min(0).nullable(),
  source: z.enum(["manual", "workout"]),
  label: z.string().nullable(),
});

/** Every lift the caller has logged, and the body weights they've entered. */
export async function getMyLifts(): Promise<Lifts> {
  const { supabase, user } = await authed();
  const [lifts, weights] = await Promise.all([
    supabase.rpc("get_my_lifts"),
    supabase.from("body_weights").select("day, kg").eq("user_id", user.id).order("day"),
  ]);
  if (lifts.error) console.error("get_my_lifts failed:", lifts.error.message);
  if (weights.error) console.error("body_weights failed:", weights.error.message);
  return {
    sets: (Array.isArray(lifts.data) ? lifts.data : []).flatMap((raw: unknown) => {
      const r = setSchema.safeParse(raw);
      return r.success ? [r.data] : [];
    }),
    weights: (weights.data ?? []).map((w) => ({ day: w.day as string, kg: Number(w.kg) })),
  };
}

const inputSchema = z.object({
  lift: z.string(),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  reps: z.number().int().min(1).max(500),
  kg: z.number().min(0).max(600).nullable(),
  /** Entered along with a body weight move. */
  bodyKg: z.number().min(25).max(350).nullable(),
});

export async function logLift(raw: unknown): Promise<Result> {
  const { supabase, user } = await authed();
  const p = inputSchema.safeParse(raw);
  const lift = p.success ? liftFor(p.data.lift) : null;
  if (!p.success || !lift) return { error: "Check the weight, reps and date." };
  const r = p.data;
  if (r.date > new Date(Date.now() + 86400000).toISOString().slice(0, 10))
    return { error: "That date is in the future." };
  if (lift.load !== "body" && !r.kg) return { error: "Add the weight." };
  if (tooHeavy(lift, r.kg, r.reps, r.bodyKg))
    return { error: "That's more than the world record. Check the weight and reps." };
  if (lift.load === "body" && r.bodyKg) {
    const { data } = await supabase.from("body_weights").select("day, kg").eq("user_id", user.id);
    const had = bodyWeightOn((data ?? []).map((w) => ({ day: w.day as string, kg: Number(w.kg) })), r.date);
    if (had === null || Math.abs(had - r.bodyKg) > 0.05) {
      const { error } = await supabase
        .from("body_weights")
        .upsert({ user_id: user.id, day: r.date, kg: r.bodyKg }, { onConflict: "user_id,day" });
      if (error) return FAILED;
    }
  }
  const { error } = await supabase.from("lift_results").insert({
    user_id: user.id,
    occurred_on: r.date,
    lift: lift.key,
    reps: r.reps,
    weight_kg: r.kg,
  });
  if (error) return FAILED;
  revalidatePath("/levels");
  return { ok: true };
}

export async function deleteLift(id: string): Promise<Result> {
  const { supabase, user } = await authed();
  const { error } = await supabase.from("lift_results").delete().eq("id", id).eq("user_id", user.id);
  if (error) return { error: "Couldn't remove that. Try again." };
  revalidatePath("/levels");
  return { ok: true };
}
