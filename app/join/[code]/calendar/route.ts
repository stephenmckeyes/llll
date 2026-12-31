// What a link is about as a calendar file, for people who aren't on Mission.

import { shareEntries, shareFile } from "@/lib/domain/share";
import { todayInTimeZone } from "@/lib/domain/today-in-time-zone";
import { readShare } from "@/lib/supabase/share";

export async function GET(request: Request, { params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  const share = await readShare(code);
  const entries = share ? shareEntries(share, todayInTimeZone(share.from.timezone)) : [];
  if (!share || entries.length === 0) return new Response("There's nothing to add any more.", { status: 404 });
  const url = `https://${request.headers.get("host") ?? new URL(request.url).host}/join/${code}`;
  return new Response(shareFile(share, entries, code, url, new Date()), {
    headers: {
      "Content-Type": "text/calendar; charset=utf-8",
      "Content-Disposition": 'inline; filename="mission.ics"',
      "Cache-Control": "no-store",
    },
  });
}
