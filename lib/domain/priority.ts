import type { SupabaseClient } from "@supabase/supabase-js";

/** Save the form's "My one priority" switch. It lives on the profile, so turning it on
 *  here turns it off wherever it was (migration 0128). */
export async function savePriority(
  supabase: SupabaseClient,
  userId: string,
  activityId: string,
  fd: FormData
): Promise<void> {
  if (!fd.has("isPriority")) return;
  if (String(fd.get("isPriority")) === "true") {
    await supabase.from("profiles").update({ priority_activity_id: activityId }).eq("id", userId);
  } else {
    await supabase
      .from("profiles")
      .update({ priority_activity_id: null })
      .eq("id", userId)
      .eq("priority_activity_id", activityId);
  }
}
