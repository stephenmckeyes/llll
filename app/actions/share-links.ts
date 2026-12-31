// Links to send to people who may not be on Mission (0135, user, Dec 31): make one, turn it
// off, say yes to one, and hear who came in through yours.

"use server";

import { randomBytes } from "node:crypto";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";

import { SHARE_KINDS, isShareCode, parseShare, shareCode, shareMessage, shareTitle, type ShareKind } from "@/lib/domain/share";
import { createClient } from "@/lib/supabase/server";
import { followShare } from "@/lib/supabase/share";

const FAILED = { error: "Couldn't make the link. Try again." };
const DAYS = 30;

async function authed() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  return { supabase, user };
}

export type MadeLink = { code: string; title: string; message: string; until: string };

/** The same thing keeps the same link; opening it again gives it another 30 days. */
export async function makeShareLink(kind: ShareKind, refId: string | null): Promise<{ error: string } | MadeLink> {
  const ok = z.object({ kind: z.enum(SHARE_KINDS), refId: z.string().uuid().nullable() }).safeParse({ kind, refId });
  if (!ok.success || (kind === "friend") !== (refId === null)) return FAILED;
  const { supabase, user } = await authed();
  const until = new Date(Date.now() + DAYS * 86_400_000).toISOString();

  const mine = supabase.from("share_links").select("code").eq("user_id", user.id).eq("kind", kind);
  const { data: had } = await (refId ? mine.eq("ref_id", refId) : mine.is("ref_id", null)).maybeSingle();
  let code = had?.code as string | undefined;
  if (code) await supabase.from("share_links").update({ expires_at: until }).eq("code", code);
  else {
    code = shareCode(randomBytes(12));
    const { error } = await supabase.from("share_links").insert({ code, user_id: user.id, kind, ref_id: refId, expires_at: until });
    if (error) return FAILED;
  }
  const { data } = await supabase.rpc("get_share_link", { p_code: code });
  const share = data ? parseShare(data) : null;
  if (!share) {
    await supabase.from("share_links").delete().eq("code", code);
    return { error: "This one can't be shared with a link." };
  }
  return { code, title: shareTitle(share), message: shareMessage(share), until };
}

export async function stopShareLink(code: string): Promise<{ error: string } | { ok: true }> {
  const { supabase, user } = await authed();
  const { error } = await supabase.from("share_links").delete().eq("code", code).eq("user_id", user.id);
  return error ? { error: "Couldn't turn it off. Try again." } : { ok: true };
}

/** "Yes" on the page behind a link, for someone who's signed in. */
export async function acceptShareLink(code: string): Promise<void> {
  await authed();
  if (!isShareCode(code)) redirect("/");
  const to = await followShare(code, false);
  revalidatePath("/friends");
  redirect(to ?? `/join/${code}`);
}

/** Friends who came in through your link since you last looked. */
export async function getLinkJoins(): Promise<string[]> {
  const { supabase, user } = await authed();
  const { data } = await supabase.from("share_link_joins").select("friend_id").eq("inviter_id", user.id).order("created_at", { ascending: false }).limit(50);
  return (data ?? []).map((r) => r.friend_id as string);
}

export async function clearLinkJoin(friendId: string): Promise<{ error: string } | { ok: true }> {
  const { supabase, user } = await authed();
  const { error } = await supabase.from("share_link_joins").delete().eq("inviter_id", user.id).eq("friend_id", friendId);
  return error ? { error: "Couldn't clear it. Try again." } : { ok: true };
}
