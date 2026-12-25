"use server";

// ---------------------------------------------------------------------------
// Levels (migration 0099) — see lib/domain/levels.ts for the XP math.
// NOTE: "use server" — only async functions may be exported.
// ---------------------------------------------------------------------------

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { NO_SKILL, isSkillKey } from "@/lib/domain/skill-tree";
import { createClient } from "@/lib/supabase/server";

async function authed() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  return { supabase, user };
}

/** What earned the XP in one skill, most completions first. */
export async function getSkillActivities(
  tag: string
): Promise<Array<{ id: string; name: string; total: number }>> {
  const { supabase } = await authed();
  const { data } = await supabase.rpc("get_my_skill_activities", { p_tag: tag });
  return ((data ?? []) as Array<{ activity_id: string; name: string; total: number }>).map((r) => ({
    id: r.activity_id,
    name: r.name,
    total: r.total,
  }));
}

/** Which baseline skill a tag counts toward ('none' = none). */
export async function setTagSkill(
  tagId: string,
  skill: string
): Promise<{ ok: true } | { error: string }> {
  if (skill !== NO_SKILL && !isSkillKey(skill)) return { error: "Unknown skill." };
  const { supabase, user } = await authed();
  const { data, error } = await supabase
    .from("tags")
    .update({ skill_key: skill })
    .eq("id", tagId)
    .eq("user_id", user.id)
    .select("id");
  if (error || !data || data.length === 0) return { error: "Couldn't save that. Try again." };
  revalidatePath("/levels");
  return { ok: true };
}

/** Put a tag on / take it off the Levels page (its history is untouched). */
export async function setTagCountsAsSkill(
  tagId: string,
  counts: boolean
): Promise<{ ok: true } | { error: string }> {
  const { supabase, user } = await authed();
  const { data, error } = await supabase
    .from("tags")
    .update({ counts_as_skill: counts })
    .eq("id", tagId)
    .eq("user_id", user.id)
    .select("id");
  if (error) return { error: error.message };
  if (!data || data.length === 0) return { error: "Tag not found." };
  revalidatePath("/levels");
  return { ok: true };
}
