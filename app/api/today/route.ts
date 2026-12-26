// ---------------------------------------------------------------------------
// /api/today — for the service worker and the Today screen, which can't use
// server actions from a notification.
//   GET  → today's unfinished activities.
//   POST { instance } → log one completion, same path as the Complete button.
// Signed-in cookie only. POST also refuses anything not sent by our own pages.
// ---------------------------------------------------------------------------

import { NextResponse } from "next/server";

import { completeInstance } from "@/app/actions/activities";
import type { Today } from "@/lib/domain/today";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";
const NO_STORE = { headers: { "cache-control": "no-store" } };

async function load(): Promise<Today | null> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;
  const { data, error } = await supabase.rpc("get_my_today");
  if (error) throw new Error(error.message);
  return data as Today | null;
}

export async function GET() {
  const today = await load();
  if (!today) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  return NextResponse.json(today, NO_STORE);
}

export async function POST(request: Request) {
  const site = request.headers.get("sec-fetch-site");
  const json = request.headers.get("content-type")?.startsWith("application/json");
  if (!json || (site && site !== "same-origin")) {
    return NextResponse.json({ error: "Not allowed" }, { status: 403 });
  }
  const body = (await request.json().catch(() => null)) as { instance?: unknown } | null;
  const before = await load();
  if (!before) return NextResponse.json({ error: "Not signed in" }, { status: 401 });

  const item = before.items.find((i) => i.instance === body?.instance);
  // Already done (e.g. on another device): nothing to do.
  if (!item) return NextResponse.json({ item: null, day: before.day }, NO_STORE);
  if (!item.canComplete) {
    return NextResponse.json({ error: "Open Mission to finish this one." }, { status: 409 });
  }

  await completeInstance(item.instance);
  const after = await load();
  const left = after?.items.find((i) => i.instance === item.instance) ?? null;
  if (left && left.done <= item.done) {
    return NextResponse.json({ error: "Couldn't save that. Try again." }, { status: 500 });
  }
  return NextResponse.json({ item: left, day: before.day }, NO_STORE);
}
