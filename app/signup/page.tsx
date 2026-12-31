// /signup: create a new account. ?from=<code> = came in through a link someone sent (0135).

import { shareLead } from "@/lib/domain/share";
import { readShare } from "@/lib/supabase/share";

import { SignUpForm } from "./signup-form";

export default async function SignUpPage({ searchParams }: { searchParams: Promise<{ from?: string | string[] }> }) {
  const { from } = await searchParams;
  const share = typeof from === "string" ? await readShare(from) : null;
  return <SignUpForm from={share ? (from as string) : null} friend={share?.from.name ?? null} about={share && share.kind !== "friend" ? `${shareLead(share)}${share.kind === "mission" && !share.adventure ? ":" : ""} ${share.it.name}` : null} />;
}
