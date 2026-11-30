import type { SharedActivity } from "@/app/actions/sharing";
/** A share's Total View bucket (0095), mirroring the owner's own buckets.
 *  Falls back to archived-vs-active where buckets aren't provided. */
export function shareBucket(s: SharedActivity): "active" | "past" | "archived" {
  return s.bucket ?? (s.archivedAt !== null ? "archived" : "active");
}
