// Clubs and guilds became groups (migration 0119); old links still work.
import { redirect } from "next/navigation";

export default async function OldGuildsPage({
  searchParams,
}: {
  searchParams: Promise<{ id?: string | string[] }>;
}) {
  const { id } = await searchParams;
  redirect(typeof id === "string" ? `/friends/groups?id=${encodeURIComponent(id)}` : "/friends/groups");
}
