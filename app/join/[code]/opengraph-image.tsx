// What a link looks like in a text message or a chat.

import { headers } from "next/headers";

import { readShare } from "@/lib/supabase/share";

import { sharePicture } from "./share-picture";

export const alt = "An invitation on Mission";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default async function Image({ params }: { params: Promise<{ code: string }> }) {
  const [{ code }, h] = await Promise.all([params, headers()]);
  return sharePicture(await readShare(code), h.get("host") ?? "", size);
}
