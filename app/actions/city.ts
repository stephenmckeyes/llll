"use server";

// ---------------------------------------------------------------------------
// The caller's saved city (migration 0124). Private to them.
//
// NOTE: "use server" — only async functions may be exported.
// ---------------------------------------------------------------------------

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";

import type { City } from "@/lib/domain/city";
import { readHomeCity } from "@/lib/supabase/home-city";
import { createClient } from "@/lib/supabase/server";

const citySchema = z.object({
  name: z.string().trim().min(1).max(120),
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
});

export async function getMyCity(): Promise<City | null> {
  return readHomeCity();
}

/** Save a city, or null to remove it. */
export async function setMyCity(city: City | null): Promise<{ ok: true } | { error: string }> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  let failed;
  if (city === null) {
    ({ error: failed } = await supabase.from("home_cities").delete().eq("user_id", user.id));
  } else {
    const parsed = citySchema.safeParse(city);
    if (!parsed.success) return { error: "Pick a city from the list." };
    ({ error: failed } = await supabase
      .from("home_cities")
      .upsert({ user_id: user.id, ...parsed.data, updated_at: new Date().toISOString() }));
  }
  if (failed) return { error: "Couldn't save that. Try again." };
  revalidatePath("/adventures");
  revalidatePath("/friends/invitations");
  revalidatePath("/settings/city");
  return { ok: true };
}
