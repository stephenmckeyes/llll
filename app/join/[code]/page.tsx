// The page behind a link someone sent you (0135). Works without an account: what it's about,
// a way to do it together, and a way to put it on your own calendar and leave it at that.

import type { Metadata } from "next";
import { headers } from "next/headers";
import Link from "next/link";

import { acceptShareLink } from "@/app/actions/share-links";
import { LocationMapLazy } from "@/app/_components/location-map-lazy";
import { shareEntries, shareGoogle, shareLead, shareSize, shareTitle, shareWhen, type Share } from "@/lib/domain/share";
import { summarizeRhythm } from "@/lib/domain/rhythm-summary";
import { todayInTimeZone } from "@/lib/domain/today-in-time-zone";
import { createClient } from "@/lib/supabase/server";
import { readShare } from "@/lib/supabase/share";
import { mapsLink } from "@/lib/ui/maps-link";

import { YesButton } from "./yes-button";

type Props = { params: Promise<{ code: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const share = await readShare((await params).code);
  const title = share ? (share.kind === "friend" ? shareLead(share) : `${shareLead(share)}${share.kind === "mission" && !share.adventure ? ":" : ""} ${shareTitle(share)}`) : "Mission";
  const description = (share && (shareWhen(share) ?? share.adventure?.place)) || "Pick an adventure. Do the weeks that get you there. Bring your friends.";
  return {
    title,
    description,
    // Meant for whoever it was sent to, not for search engines.
    robots: { index: false, follow: false },
    openGraph: { title, description, type: "website" },
    twitter: { card: "summary_large_image", title, description },
  };
}

const primary =
  "flex min-h-12 w-full items-center justify-center rounded-lg bg-zinc-900 px-6 text-base font-semibold text-white hover:bg-zinc-700 dark:bg-zinc-50 dark:text-zinc-900 dark:hover:bg-zinc-300";
const secondary =
  "flex min-h-12 flex-1 items-center justify-center rounded-lg border border-zinc-300 px-2 text-center text-base font-medium hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-900";

const YES: Record<Share["kind"], (name: string) => string> = {
  friend: (n) => `Join ${n}`,
  mission: (n) => `Do it with ${n}`,
  activity: (n) => `Do it with ${n}`,
  invitation: () => "I'm coming",
  adventure: (n) => `Do it with ${n}`,
};

export default async function JoinPage({ params }: Props) {
  const [{ code }, h, supabase] = await Promise.all([params, headers(), createClient()]);
  const [share, { data: auth }] = await Promise.all([readShare(code), supabase.auth.getUser()]);
  if (!share)
    return (
      <main className="trail-top mx-auto flex min-h-svh w-full max-w-md flex-col justify-center gap-6 p-6">
        <h1 className="text-3xl font-semibold tracking-tight">This link doesn&rsquo;t work any more</h1>
        <p className="text-zinc-600 dark:text-zinc-400">Links last 30 days, and whoever sent it can turn it off. Ask them for a new one.</p>
        <Link href="/" className={primary}>
          See what Mission is
        </Link>
      </main>
    );

  const signedIn = !!auth.user;
  const who = share.from.name;
  const language = h.get("accept-language") ?? "en-US";
  const unit = share.it.unit ?? (/^[a-z]{2}-(US|GB|LR)/i.test(language) ? "mi" : "km");
  const format = /^(en-(US|CA|AU|NZ|IN|PH)|\*|$)/i.test(language) ? "12h" : "24h";
  const { it, adventure } = share;
  const when = shareWhen(share, format);
  const size = shareSize(share, unit);
  const entries = shareEntries(share, todayInTimeZone(share.from.timezone));
  const google = shareGoogle(share, entries, `https://${h.get("host")}/join/${code}`);
  const point = it.lat != null && it.lng != null ? { lat: it.lat, lng: it.lng } : null;

  return (
    <main className="trail-top trail-tall mx-auto flex min-h-svh w-full max-w-md flex-col justify-center gap-7 p-6 py-14">
      <header className="flex flex-col gap-2">
        {share.kind === "friend" ? (
          <h1 className="break-words text-4xl font-semibold tracking-tight">{shareLead(share)}</h1>
        ) : (
          <>
            <p className="text-lg text-zinc-600 dark:text-zinc-400">{shareLead(share)}</p>
            <h1 className="break-words text-4xl font-semibold tracking-tight">{shareTitle(share)}</h1>
          </>
        )}
        <div className="mt-1 flex flex-col gap-1 text-lg">
          {when && <p>{when}</p>}
          {size && <p>{size}</p>}
          {(it.place ?? adventure?.place) && <p>{it.place ?? adventure?.place}</p>}
          {it.place_kind === "private" && <p className="text-sm text-zinc-600 dark:text-zinc-400">{who} will tell you where.</p>}
        </div>
      </header>

      {share.kind === "friend" && (
        <p className="text-lg text-zinc-600 dark:text-zinc-400">
          Mission is a calendar for the things you want to do. Pick a hike, a race or anything else, get a week that builds up to it, and see how your friends are doing.
        </p>
      )}
      {it.notes && <p className="whitespace-pre-wrap break-words">{it.notes}</p>}
      {!it.notes && adventure?.about && share.kind !== "mission" && <p className="line-clamp-6 whitespace-pre-wrap break-words text-zinc-600 dark:text-zinc-400">{adventure.about}</p>}

      {it.week.length > 0 && (
        <section className="flex flex-col gap-1">
          <h2 className="text-xl font-semibold tracking-tight">What {who} does each week</h2>
          <ul className="divide-y divide-zinc-200 dark:divide-zinc-800">
            {it.week.map((w, i) => (
              <li key={i} className="flex min-h-11 items-center justify-between gap-4 py-2">
                <span className="min-w-0 break-words font-medium">{w.name}</span>
                <span className="shrink-0 text-sm text-zinc-600 dark:text-zinc-400">{summarizeRhythm(w.rhythm)}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {point && (
        <section className="flex flex-col gap-2">
          <LocationMapLazy point={point} height={180} />
          <a href={mapsLink(point)} target="_blank" rel="noopener noreferrer" className="flex min-h-11 items-center self-start font-medium underline underline-offset-2">
            Open in Maps
          </a>
        </section>
      )}

      <section className="flex flex-col gap-3">
        {share.mine ? (
          <>
            <p className="rounded-lg bg-zinc-100 px-4 py-3 text-sm dark:bg-zinc-900">This is your link. It&rsquo;s what people see when you send it.</p>
            <Link href="/" className={primary}>
              Back to my calendar
            </Link>
          </>
        ) : signedIn ? (
          <form action={acceptShareLink.bind(null, code)}>
            <YesButton className={primary}>{share.friends ? "Open it" : YES[share.kind](who)}</YesButton>
          </form>
        ) : (
          <Link href={`/signup?from=${code}`} className={primary}>
            {YES[share.kind](who)}
          </Link>
        )}
        {!share.mine && !share.friends && (
          <p className="text-center text-sm text-zinc-600 dark:text-zinc-400">
            {signedIn ? `You and ${who} will be friends on Mission.` : `You'll make an account, and you and ${who} will be friends on Mission.`}
          </p>
        )}
        {!signedIn && (
          <Link href={`/login?from=${code}`} className="min-h-11 self-center px-4 py-2 text-sm font-medium underline underline-offset-2">
            I have an account
          </Link>
        )}
      </section>

      {!signedIn && entries.length > 0 && (
        <section className="flex flex-col gap-3 border-t border-zinc-200 pt-6 dark:border-zinc-800">
          <h2 className="text-lg font-semibold tracking-tight">Or put it on your own calendar</h2>
          <div className="flex gap-2">
            <a href={`/join/${code}/calendar`} className={secondary}>
              Apple or Outlook
            </a>
            {google && (
              <a href={google} target="_blank" rel="noopener noreferrer" className={secondary}>
                Google
              </a>
            )}
          </div>
        </section>
      )}
    </main>
  );
}
