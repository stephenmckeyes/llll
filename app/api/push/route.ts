// ---------------------------------------------------------------------------
// POST /api/push — sends the queued push notifications (migration 0102).
//
// Called by the database (pg_cron → pg_net) within a minute of something being
// queued. The bearer secret is checked in Postgres by claim_push_batch; without
// it there is nothing to read and nothing happens. The VAPID key comes back
// with the batch, so no extra environment variables are needed.
// ---------------------------------------------------------------------------

import { createClient } from "@supabase/supabase-js";
import { NextResponse } from "next/server";
import { sendNotification } from "web-push";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

type Batch = {
  publicKey: string;
  privateKey: string;
  subject: string;
  items: Array<{
    id: number;
    title: string;
    body: string;
    url: string;
    /** Activity notices: which occurrence and day (migration 0105). */
    data: { silent?: boolean; ttl?: number; [k: string]: unknown } | null;
    devices: Array<{ id: string; endpoint: string; p256dh: string; auth: string }>;
  }>;
};

export async function POST(request: Request) {
  const secret = /^Bearer (.{32,200})$/.exec(
    request.headers.get("authorization") ?? ""
  )?.[1];
  if (!secret) return NextResponse.json({ error: "Not allowed" }, { status: 401 });

  const supabase = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    { auth: { persistSession: false } }
  );
  const { data, error } = await supabase.rpc("claim_push_batch", { p_secret: secret });
  if (error) return NextResponse.json({ error: "Not allowed" }, { status: 401 });
  const batch = data as Batch | null;
  if (!batch) return NextResponse.json({ sent: 0 });

  const sent: number[] = [];
  const gone = new Set<string>();
  await Promise.all(
    batch.items.map(async (item) => {
      const payload = JSON.stringify({
        title: item.title,
        body: item.body,
        url: item.url,
        tag: String(item.id),
        ...item.data,
      });
      const ttl = Math.min(Math.max(Number(item.data?.ttl) || 3600, 60), 86_400);
      const results = await Promise.all(
        item.devices.map(async (d) => {
          try {
            await sendNotification(
              { endpoint: d.endpoint, keys: { p256dh: d.p256dh, auth: d.auth } },
              payload,
              {
                TTL: ttl,
                urgency: "high",
                timeout: 8000,
                vapidDetails: {
                  subject: batch.subject,
                  publicKey: batch.publicKey,
                  privateKey: batch.privateKey,
                },
              }
            );
            return true;
          } catch (e) {
            const status = (e as { statusCode?: number }).statusCode;
            // The device uninstalled or turned notifications off.
            if (status === 404 || status === 410) {
              gone.add(d.id);
              return true;
            }
            console.error("push failed", status ?? (e as Error).name);
            return false;
          }
        })
      );
      // Reached at least one device (or has none left) → don't send it again.
      if (results.length === 0 || results.some(Boolean)) sent.push(item.id);
    })
  );

  await supabase.rpc("finish_push_batch", {
    p_secret: secret,
    p_sent: sent,
    p_gone: [...gone],
  });
  return NextResponse.json({ sent: sent.length });
}
