"use server";

// ---------------------------------------------------------------------------
// Jumps, freefall time and licenses (migration 0122): the ones entered on
// /levels/skydiving plus outings at a drop zone. Totals: lib/domain/skydiving.ts.
//
// NOTE: "use server" — only async functions may be exported.
// ---------------------------------------------------------------------------

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";

import { LICENSES, type Skydive } from "@/lib/domain/skydiving";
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

const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

const entrySchema = z.object({
  id: z.string(),
  date: day,
  jumps: z.number(),
  freefallSec: z.number(),
  license: z.enum(LICENSES).nullable(),
  place: z.string().nullable(),
  adventureId: z.string().nullable(),
});

/** Every entry of the caller, newest first. */
export async function getMySkydives(): Promise<Skydive[]> {
  const { supabase } = await authed();
  const { data, error } = await supabase.rpc("get_my_skydives");
  if (error) {
    console.error("get_my_skydives failed:", error.message);
    return [];
  }
  return z.array(entrySchema).safeParse(data).data ?? [];
}

const inputSchema = z.object({
  date: day,
  jumps: z.number().int().min(0).max(50000),
  freefallSec: z.number().int().min(0).max(3600000),
  license: z.enum(LICENSES).nullable(),
});

export async function logSkydives(raw: z.input<typeof inputSchema>): Promise<Result> {
  const { supabase, user } = await authed();
  const r = inputSchema.safeParse(raw);
  if (!r.success) return { error: "Check the numbers and the date." };
  const v = r.data;
  if (v.date > new Date(Date.now() + 86400000).toISOString().slice(0, 10))
    return { error: "That date is in the future." };
  if (v.jumps === 0 && v.freefallSec > 0) return { error: "Add how many jumps that was." };
  if (v.jumps === 0 && !v.license) return { error: "Add your jumps or a license." };
  // The longest ordinary freefalls are about two minutes a jump.
  if (v.freefallSec > v.jumps * 300) return { error: "That's over 5 minutes of freefall a jump. Check the numbers." };
  const { error } = await supabase.from("skydive_log").insert({
    user_id: user.id,
    occurred_on: v.date,
    jumps: v.jumps,
    freefall_sec: v.freefallSec,
    license: v.license,
  });
  if (error) return { error: "Couldn't save that. Try again." };
  revalidatePath("/levels");
  return { ok: true };
}

export async function deleteSkydives(id: string): Promise<Result> {
  const { supabase, user } = await authed();
  const { error } = await supabase.from("skydive_log").delete().eq("id", id).eq("user_id", user.id);
  if (error) return { error: "Couldn't remove that. Try again." };
  revalidatePath("/levels");
  return { ok: true };
}
