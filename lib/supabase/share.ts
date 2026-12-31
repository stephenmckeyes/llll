// Reading and following a share link (0135). Works signed out: the database function behind
// it only hands over what may be shown.

import { cache } from "react";

import { afterYes, isShareCode, parseShare, type Accepted, type Share } from "@/lib/domain/share";
import { createClient } from "@/lib/supabase/server";

export const readShare = cache(async (code: string): Promise<Share | null> => {
  if (!isShareCode(code)) return null;
  const supabase = await createClient();
  const { data } = await supabase.rpc("get_share_link", { p_code: code });
  return data ? parseShare(data) : null;
});

/** Says yes to a link for whoever is signed in, and where to go next. Null when it no longer works. */
export async function followShare(code: string, isNew: boolean): Promise<string | null> {
  const share = await readShare(code);
  if (!share) return null;
  const supabase = await createClient();
  const { data } = await supabase.rpc("accept_share_link", { p_code: code });
  return data ? afterYes(data as Accepted, share.it.date ?? null, isNew) : null;
}
