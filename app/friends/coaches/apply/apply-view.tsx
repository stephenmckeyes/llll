"use client";

// ---------------------------------------------------------------------------
// Coaching others: your card on top, exactly as people will see it, changing as you
// type below. Sending it in the first time asks to agree to the coach agreement.
// ---------------------------------------------------------------------------

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";

import {
  applyAsCoach,
  stopCoaching,
  type CoachPlanSummary,
  type MyCoachProfile,
} from "@/app/actions/coaches";
import { TermsModal } from "@/app/_components/agreement-prompts";
import { COACH_CONDUCT_TERMS, needsAck } from "@/lib/domain/agreements";
import { SPECIALTIES, type Specialty } from "@/lib/domain/coach-specialties";

import { BackButton } from "@/app/_components/back-button";
import { CoachCard, CoachStatusBadge, PRIMARY, QUIET, chip } from "../coach-ui";
import { CoachPlansSection } from "../coach-plans";

export function ApplyCoachView({
  me,
  myProfile,
  acks,
  plans,
}: {
  /** For the card. */
  me: { userId: string; displayName: string | null; username: string | null };
  myProfile: MyCoachProfile | null;
  acks: Record<string, number>;
  plans: CoachPlanSummary[];
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [bio, setBio] = useState(myProfile?.bio ?? "");
  const [photoUrl, setPhotoUrl] = useState(myProfile?.photoUrl ?? "");
  const [price, setPrice] = useState(
    myProfile?.priceAmount != null ? String(myProfile.priceAmount) : ""
  );
  const [unit, setUnit] = useState<"day" | "week">(myProfile?.priceUnit ?? "week");
  const [specialties, setSpecialties] = useState<Specialty[]>(myProfile?.specialties ?? []);
  const [termsAccepted, setTermsAccepted] = useState(
    !!myProfile || !needsAck(acks, COACH_CONDUCT_TERMS)
  );
  const [showTerms, setShowTerms] = useState(false);

  const inputCls =
    "min-h-11 w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-base font-normal dark:border-zinc-700 dark:bg-zinc-900";
  const label = "flex flex-col gap-1.5 text-sm font-semibold";
  const amount = price.trim() === "" || !Number.isFinite(Number(price)) ? null : Number(price);
  const photo = /^https?:\/\//.test(photoUrl.trim()) ? photoUrl.trim() : null;

  function persist() {
    setError(null);
    setSaved(false);
    if (price.trim() !== "" && (amount == null || amount < 0)) {
      setError("Enter a valid price, or leave it blank.");
      return;
    }
    startTransition(async () => {
      const res = await applyAsCoach({
        bio,
        photoUrl,
        priceAmount: amount,
        priceUnit: amount != null ? unit : null,
        specialties,
      });
      if ("error" in res) setError(res.error);
      else {
        setSaved(true);
        router.refresh();
      }
    });
  }

  function submit() {
    if (!termsAccepted) {
      setShowTerms(true);
      return;
    }
    persist();
  }

  return (
    <main className="trail-top mx-auto flex h-full w-full max-w-2xl flex-col gap-6 overflow-y-auto bg-white p-6 dark:bg-zinc-950">
      <div className="flex flex-col gap-3">
        <BackButton href="/friends/coaches" label="Coaches" />
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h1 className="text-3xl font-semibold tracking-tight">{myProfile ? "Your coach profile" : "Coach others"}</h1>
          {myProfile && <CoachStatusBadge status={myProfile.status} />}
        </div>
        {myProfile?.status === "rejected" && <p className="text-sm">It wasn’t approved. Change it below and send it again.</p>}
      </div>

      <ul aria-label="How people will see you">
        <CoachCard
          coach={{
            ...me,
            bio: bio.trim() || "What you've done, and how you help people get there.",
            photoUrl: photo,
            priceAmount: amount,
            priceUnit: amount == null ? null : unit,
            ratingAvg: null,
            ratingCount: 0,
            specialties,
          }}
        />
      </ul>

      {showTerms && (
        <TermsModal
          agreement={COACH_CONDUCT_TERMS}
          onCancel={() => setShowTerms(false)}
          onAccept={() => {
            setShowTerms(false);
            setTermsAccepted(true);
            persist();
          }}
        />
      )}

      <fieldset>
        <legend className="mb-1.5 text-sm font-semibold">What do you coach?</legend>
        <div className="flex flex-wrap gap-1.5">
          {SPECIALTIES.map((s) => {
            const on = specialties.includes(s.key);
            return (
              <button
                key={s.key}
                type="button"
                aria-pressed={on}
                onClick={() => setSpecialties((x) => (on ? x.filter((k) => k !== s.key) : [...x, s.key]))}
                className={chip(on)}
              >
                <span aria-hidden>{s.emoji}</span> {s.name}
              </button>
            );
          })}
        </div>
      </fieldset>
      <label className={label}>
        About you
        <textarea value={bio} onChange={(e) => setBio(e.target.value)} rows={5} className={inputCls} />
      </label>
      <div className={label}>
        <label htmlFor="coach-price">Price</label>
        <div className="flex gap-2">
          <input
            id="coach-price"
            type="number"
            inputMode="decimal"
            min={0}
            step="0.01"
            value={price}
            onChange={(e) => setPrice(e.target.value)}
            placeholder="Blank = ask me"
            className={inputCls}
          />
          <select aria-label="Per" value={unit} onChange={(e) => setUnit(e.target.value as "day" | "week")} className={`${inputCls} !w-auto`}>
            <option value="day">a day</option>
            <option value="week">a week</option>
          </select>
        </div>
        <span className="font-normal text-zinc-600 dark:text-zinc-400">Mission doesn’t handle payments. You and the person you coach settle that yourselves.</span>
      </div>
      <label className={label}>
        Link to a photo of you
        <input type="url" value={photoUrl} onChange={(e) => setPhotoUrl(e.target.value)} placeholder="https://" className={inputCls} />
      </label>

      {error && (
        <p role="alert" className="text-sm text-red-600 dark:text-red-400">
          {error}
        </p>
      )}
      <div className="flex flex-col gap-2">
        <button type="button" onClick={submit} disabled={isPending} className={`${PRIMARY} min-h-12 text-base`}>
          {isPending ? "Sending…" : myProfile ? "Save" : "Send for review"}
        </button>
        <p role="status" className="text-sm text-zinc-600 dark:text-zinc-400">
          {saved
            ? myProfile?.status === "verified"
              ? "Saved."
              : "Saved. You’ll be listed once it’s been read."
            : !myProfile && "Someone reads it first. Then you’re listed."}
        </p>
      </div>

      {myProfile && <CoachPlansSection plans={plans} />}
      {myProfile && (
        <button
          type="button"
          disabled={isPending}
          onClick={() => {
            if (!window.confirm("Take your card down? Your clients, chats and plans stay. To be listed again you'd send it for review again.")) return;
            setError(null);
            startTransition(async () => {
              const r = await stopCoaching();
              if ("error" in r) setError(r.error);
              else router.replace("/friends/coaches");
            });
          }}
          className={`${QUIET} self-start text-red-700 dark:text-red-400`}
        >
          Stop being listed as a coach
        </button>
      )}
    </main>
  );
}
