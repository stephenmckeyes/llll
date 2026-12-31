// The tall picture, to send or post by itself. The link is written on it.

import { readShare } from "@/lib/supabase/share";

import { sharePicture } from "../share-picture";

export async function GET(request: Request, { params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  const share = await readShare(code);
  if (!share) return new Response("This link doesn't work any more.", { status: 404 });
  const host = request.headers.get("host") ?? new URL(request.url).host;
  return sharePicture(share, `${host}/join/${code}`, { width: 1080, height: 1350 });
}
