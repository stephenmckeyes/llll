"use server";

// ---------------------------------------------------------------------------
// Reviews (migration 0103) — which you want, which are new, and marking one
// seen. The numbers themselves are calculated on read (lib/domain/reviews.ts).
// NOTE: "use server" — only async functions may be exported.
// ---------------------------------------------------------------------------

import { redirect } from "next/navigation";

import {
  CADENCES,
  isCadence,
  parsePeriod,
  periodOf,
  previousPeriod,
  type Cadence,
  type Period,
} from "@/lib/domain/reviews";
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

function todayIn(tz: string | null | undefined): string {
  try {
    return new Intl.DateTimeFormat("en-CA", { timeZone: tz ?? "UTC" }).format(new Date());
  } catch {
    return new Date().toISOString().slice(0, 10);
  }
}

/** The viewer's today, the reviews they want, and their first scheduled day. */
export async function getReviewSetup(): Promise<{
  today: string;
  cadences: Cadence[];
  first: string | null;
}> {
  const { supabase, user } = await authed();
  const [{ data: profile }, { data: first }] = await Promise.all([
    supabase.from("profiles").select("timezone, review_cadences").eq("id", user.id).maybeSingle(),
    supabase
      .from("activity_instances")
      .select("scheduled_for")
      .order("scheduled_for", { ascending: true })
      .limit(1)
      .maybeSingle(),
  ]);
  const p = profile as { timezone: string | null; review_cadences: string[] | null } | null;
  return {
    today: todayIn(p?.timezone),
    cadences: CADENCES.filter((c) => (p?.review_cadences ?? []).includes(c)),
    first: (first as { scheduled_for: string } | null)?.scheduled_for ?? null,
  };
}

/** Reviews that finished and haven't been opened: the latest of each kind. */
export async function getNewReviews(): Promise<Period[]> {
  const { supabase, user } = await authed();
  const { data: profile } = await supabase
    .from("profiles")
    .select("timezone, review_cadences")
    .eq("id", user.id)
    .maybeSingle();
  const p = profile as { timezone: string | null; review_cadences: string[] | null } | null;
  const today = todayIn(p?.timezone);
  const latest = (p?.review_cadences ?? [])
    .filter(isCadence)
    .map((c) => previousPeriod(periodOf(c, today)));
  if (latest.length === 0) return [];

  const { data: seen } = await supabase
    .from("review_seen")
    .select("cadence, period_start")
    .in("period_start", latest.map((l) => l.start));
  const seenKeys = new Set(
    ((seen ?? []) as Array<{ cadence: string; period_start: string }>).map(
      (s) => `${s.cadence}:${s.period_start}`
    )
  );
  const fresh = latest.filter((l) => !seenKeys.has(`${l.cadence}:${l.start}`));
  // Nothing was planned → nothing to review.
  const withData = await Promise.all(
    fresh.map(async (l) => {
      const { data } = await supabase
        .from("activity_instances")
        .select("id")
        .gte("scheduled_for", l.start)
        .lte("scheduled_for", l.end)
        .limit(1);
      return (data ?? []).length > 0;
    })
  );
  return fresh.filter((_, i) => withData[i]);
}

export async function markReviewSeen(cadence: string, start: string): Promise<Result> {
  const { supabase, user } = await authed();
  const p = parsePeriod(cadence, start, todayIn("Pacific/Kiritimati"));
  if (!p) return { error: "Unknown review." };
  const { error } = await supabase
    .from("review_seen")
    .upsert(
      { user_id: user.id, cadence: p.cadence, period_start: p.start },
      { onConflict: "user_id,cadence,period_start", ignoreDuplicates: true }
    );
  return error ? { error: "Couldn't save that. Try again." } : { ok: true };
}

export async function setReviewCadences(cadences: string[]): Promise<Result> {
  const { supabase, user } = await authed();
  const next = CADENCES.filter((c) => Array.isArray(cadences) && cadences.includes(c));
  const { error } = await supabase
    .from("profiles")
    .update({ review_cadences: next })
    .eq("id", user.id);
  return error ? { error: "Couldn't save that. Try again." } : { ok: true };
}
