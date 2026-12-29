import { createHash } from "node:crypto";

export const LEAKED_PASSWORD =
  "That password has shown up in a data leak on another site, so it's easy to guess. Please pick a different one.";

/** Is this password on the public list of leaked ones? Supabase only checks this on its
 *  paid plans, so we do. The password never leaves our server: Have I Been Pwned gets the
 *  first 5 characters of its hash and sends back every ending it knows. If it can't be
 *  reached, the password is let through. */
export async function isLeakedPassword(password: string): Promise<boolean> {
  const hash = createHash("sha1").update(password).digest("hex").toUpperCase();
  try {
    const res = await fetch(`https://api.pwnedpasswords.com/range/${hash.slice(0, 5)}`, {
      headers: { "Add-Padding": "true" },
      signal: AbortSignal.timeout(3000),
      cache: "no-store",
    });
    if (!res.ok) return false;
    // Padding lines have a count of 0.
    const line = (await res.text()).split(/\r?\n/).find((l) => l.startsWith(`${hash.slice(5)}:`));
    return Number(line?.split(":")[1] ?? 0) > 0;
  } catch {
    return false;
  }
}
