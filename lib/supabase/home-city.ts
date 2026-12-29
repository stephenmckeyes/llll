import { cache } from "react";

import type { City } from "@/lib/domain/city";

import { createClient } from "./server";

/** The signed-in person's saved city; read once per page load. */
export const readHomeCity = cache(async (): Promise<City | null> => {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;
  const { data, error } = await supabase
    .from("home_cities")
    .select("name, lat, lng")
    .eq("user_id", user.id)
    .maybeSingle();
  if (error) console.error("home_cities failed:", error.message);
  return data ? { name: data.name, lat: Number(data.lat), lng: Number(data.lng) } : null;
});
