import { allRows } from "./all-rows";
import { createClient } from "./server";

/** Events already brought in from other calendars (migration 0126). RLS keeps
 *  this to the person's own. */
export async function readImportedIds(): Promise<string[]> {
  const supabase = await createClient();
  const { data } = await allRows((from, to) =>
    supabase.from("activities").select("import_uid").not("import_uid", "is", null).order("id").range(from, to)
  );
  return (data ?? []).map((r) => r.import_uid as string);
}
