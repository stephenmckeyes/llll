"use client";

// ---------------------------------------------------------------------------
// AdventureFormModal — submit a new adventure or edit one. Everything the
// detail page shows: what it is, where (place search on demand + tap the map),
// skill level + requirements, equipment, length / distance / elevation,
// people needed, prerequisites (other adventures: required or recommended),
// anything else useful. Non-admin submissions go to the admin for approval.
// ---------------------------------------------------------------------------

import { useState, useTransition } from "react";

import { submitAdventure, suggestAdventureEdit, updateAdventure } from "@/app/actions/adventures";
import { geocodeAddress, type GeocodeResult } from "@/app/actions/geocode";
import { Check } from "@/app/_components/check";
import { LocationMapLazy } from "@/app/_components/location-map-lazy";
import {
  ADVENTURE_CATEGORIES,
  ADVENTURE_SKILLS,
  CATEGORY_LABEL,
  SKILL_LABEL,
  type Adventure,
  type AdventureCategory,
  type AdventureSkill,
} from "@/lib/domain/adventures";
import { CERTIFICATES, GEAR_GROUPS, NEEDS, canTick, certificateName, gearName, usualGear } from "@/lib/domain/kit";
import { GRADES, ownScale } from "@/lib/domain/levels";
import { isTri, RACE_KEYS, raceName, type RaceKey } from "@/lib/domain/races";
import { stepRange, stepSkillsOf } from "@/lib/domain/steps";
import { useBodyScrollLock } from "@/lib/ui/body-scroll-lock";

const inputCls =
  "w-full rounded-md border border-zinc-300 bg-white px-3 py-2 text-sm shadow-sm focus:border-zinc-900 focus:outline-none dark:border-zinc-700 dark:bg-zinc-900 dark:focus:border-zinc-50";
const smallBtn =
  "rounded-md border border-zinc-300 px-2.5 py-1 text-xs font-medium hover:bg-zinc-100 disabled:opacity-50 dark:border-zinc-700 dark:hover:bg-zinc-800";
const labelCls = "text-sm font-medium";

type DurUnit = "min" | "h" | "days";
type DistUnit = "km" | "mi";
type ElevUnit = "m" | "ft";

function splitDuration(min: number | null): { value: string; unit: DurUnit } {
  if (min === null) return { value: "", unit: "h" };
  if (min % (24 * 60) === 0) return { value: String(min / (24 * 60)), unit: "days" };
  if (min % 60 === 0 || min >= 120) return { value: String(Math.round((min / 60) * 10) / 10), unit: "h" };
  return { value: String(min), unit: "min" };
}

export function AdventureFormModal({
  existing,
  suggesting = false,
  catalog,
  distUnit,
  near,
  onClose,
  onSaved,
}: {
  existing: Adventure | null;
  /** Send the changes to the admin as a suggestion instead of saving them. */
  suggesting?: boolean;
  /** Approved adventures to choose prerequisites from. */
  catalog: Adventure[];
  distUnit: DistUnit;
  /** Where the map starts before there's a pin. */
  near: { lat: number; lng: number } | null;
  onClose: () => void;
  onSaved: (msg: string) => void;
}) {
  useBodyScrollLock();
  const [name, setName] = useState(existing?.name ?? "");
  const [category, setCategory] = useState<AdventureCategory>(existing?.category ?? "hike");
  const [description, setDescription] = useState(existing?.description ?? "");
  const [locationLabel, setLocationLabel] = useState(existing?.locationLabel ?? "");
  const [point, setPoint] = useState<{ lat: number; lng: number } | null>(
    existing ? { lat: existing.lat, lng: existing.lng } : null
  );
  const [results, setResults] = useState<GeocodeResult[] | null>(null);
  const [searching, setSearching] = useState(false);
  const [skill, setSkill] = useState<AdventureSkill>(existing?.skillLevel ?? "beginner");
  const [skillNotes, setSkillNotes] = useState(existing?.skillNotes ?? "");
  const [equipment, setEquipment] = useState<string[]>(existing?.equipment ?? []);
  const [equipDraft, setEquipDraft] = useState("");
  // null = the usual gear for its type, which follows the type until it's changed.
  const [ownGear, setOwnGear] = useState<string[] | null>(existing?.gear ?? null);
  const [certificates, setCertificates] = useState<string[]>(existing?.certificates ?? []);
  const [skillMin, setSkillMin] = useState<number | null>(existing?.skillMin ?? null);
  const [skillMax, setSkillMax] = useState<number | null>(existing?.skillMax ?? null);
  const initDur = splitDuration(existing?.estDurationMinutes ?? null);
  const [durValue, setDurValue] = useState(initDur.value);
  const [durUnit, setDurUnit] = useState<DurUnit>(initDur.unit);
  const [dUnit, setDUnit] = useState<DistUnit>(distUnit);
  const [distValue, setDistValue] = useState(
    existing?.distanceKm == null
      ? ""
      : String(Math.round((distUnit === "mi" ? existing.distanceKm / 1.609344 : existing.distanceKm) * 100) / 100)
  );
  const [eUnit, setEUnit] = useState<ElevUnit>(distUnit === "mi" ? "ft" : "m");
  const [elevValue, setElevValue] = useState(
    existing?.elevationGainM == null
      ? ""
      : String(Math.round(distUnit === "mi" ? existing.elevationGainM * 3.28084 : existing.elevationGainM))
  );
  const [climbGrade, setClimbGrade] = useState(existing?.climbGrade ?? "");
  const [minPeople, setMinPeople] = useState(String(existing?.minPeople ?? 1));
  const [otherInfo, setOtherInfo] = useState(existing?.otherInfo ?? "");
  const [isEvent, setIsEvent] = useState(!!existing?.eventUrl);
  const [eventUrl, setEventUrl] = useState(existing?.eventUrl ?? "");
  const [eventOn, setEventOn] = useState(existing?.eventOn ?? "");
  const [races, setRaces] = useState<RaceKey[]>(existing?.races ?? []);
  const raceKeys: RaceKey[] = category === "triathlon" ? RACE_KEYS.filter(isTri) : category === "run" ? RACE_KEYS.filter((k) => !isTri(k)) : [];
  const [prereqs, setPrereqs] = useState<Array<{ id: string; kind: "required" | "recommended" }>>(
    existing?.prerequisites.map((p) => ({ id: p.id, kind: p.kind })) ?? []
  );
  const [prereqQuery, setPrereqQuery] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const nameById = new Map(catalog.map((a) => [a.id, a.name]));
  const prereqMatches =
    prereqQuery.trim().length < 2
      ? []
      : catalog
          .filter(
            (a) =>
              a.status === "approved" &&
              a.id !== existing?.id &&
              !prereqs.some((p) => p.id === a.id) &&
              a.name.toLowerCase().includes(prereqQuery.trim().toLowerCase())
          )
          .slice(0, 6);

  async function find() {
    setError(null);
    setResults(null);
    setSearching(true);
    try {
      const res = await geocodeAddress(locationLabel);
      if ("error" in res) setError(res.error);
      else if (res.results.length === 0) setError("No matches — try adding a town or region, or tap the map.");
      else if (res.results.length === 1) pickPlace(res.results[0]);
      else setResults(res.results);
    } finally {
      setSearching(false);
    }
  }
  function pickPlace(r: GeocodeResult) {
    setPoint({ lat: r.lat, lng: r.lng });
    if (!locationLabel.trim()) setLocationLabel(r.label.slice(0, 200));
    setResults(null);
  }

  function addEquipment() {
    const parts = equipDraft
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    if (parts.length === 0) return;
    setEquipment((xs) => Array.from(new Set([...xs, ...parts])).slice(0, 30));
    setEquipDraft("");
  }

  const dur = durValue.trim() === "" ? null : Number(durValue);
  const durMin =
    dur === null || !Number.isFinite(dur)
      ? null
      : Math.round(dur * (durUnit === "days" ? 1440 : durUnit === "h" ? 60 : 1));
  const rated = stepSkillsOf(category)[0] ?? null;
  const usual = usualGear({
    category,
    estDurationMinutes: durMin,
    climbGrade: category === "climb" ? climbGrade || null : null,
    skillMax: rated ? (skillMax ?? skillMin) : null,
  });
  const gear = ownGear ?? usual;

  function save() {
    if (isEvent && !eventUrl.trim()) return setError("Add its website, or untick the event.");
    setError(null);
    const dist = distValue.trim() === "" ? null : Number(distValue);
    const distKm = dist === null || !Number.isFinite(dist) ? null : dUnit === "mi" ? dist * 1.609344 : dist;
    const elev = elevValue.trim() === "" ? null : Number(elevValue);
    const elevM = elev === null || !Number.isFinite(elev) ? null : eUnit === "ft" ? elev / 3.28084 : elev;
    const payload = {
      name,
      description,
      category,
      locationLabel,
      lat: point?.lat,
      lng: point?.lng,
      skillLevel: skill,
      skillNotes,
      equipment: equipDraft.trim() ? [...equipment, ...equipDraft.split(",")] : equipment,
      gear: ownGear && [...ownGear].sort().join() !== [...usual].sort().join() ? ownGear : null,
      certificates,
      skillMin: rated ? skillMin : null,
      skillMax: rated ? skillMax : null,
      distanceKm: distKm === null ? null : Math.round(distKm * 100) / 100,
      elevationGainM: elevM,
      estDurationMinutes: durMin,
      climbGrade: category === "climb" ? climbGrade || null : null,
      minPeople: Number(minPeople) || 1,
      otherInfo,
      eventUrl: isEvent ? eventUrl : null,
      eventOn: isEvent ? eventOn : null,
      races: isEvent ? races.filter((k) => raceKeys.includes(k)) : [],
      prerequisites: prereqs,
    };
    startTransition(async () => {
      if (existing && suggesting) {
        const r = await suggestAdventureEdit(existing.id, payload);
        if ("error" in r) setError(r.error);
        else onSaved("Thanks! Your changes were sent for review.");
      } else if (existing) {
        const r = await updateAdventure(existing.id, payload);
        if ("error" in r) setError(r.error);
        else onSaved(existing.status === "approved" ? "Saved." : "Saved — sent for review.");
      } else {
        const r = await submitAdventure(payload);
        if ("error" in r) setError(r.error);
        else
          onSaved(
            r.status === "approved"
              ? "Added to the catalog."
              : "Submitted! It'll appear for everyone once it's approved."
          );
      }
    });
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="adventure-form-title"
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 sm:items-center"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[92svh] w-full max-w-lg flex-col overflow-hidden rounded-t-2xl bg-white shadow-xl dark:bg-zinc-950 sm:rounded-2xl"
      >
        <div className="flex items-start justify-between gap-2 border-b border-zinc-200 px-5 py-4 dark:border-zinc-800">
          <h2 id="adventure-form-title" className="text-xl font-semibold tracking-tight">
            {suggesting ? "Suggest an edit" : existing ? "Edit adventure" : "Submit an adventure"}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="-mr-1 rounded-md p-1 text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-900"
          >
            <span className="text-xl leading-none">×</span>
          </button>
        </div>

        <div className="flex flex-1 flex-col gap-4 overflow-y-auto px-5 py-4">
          <label className="flex flex-col gap-1">
            <span className={labelCls}>Name</span>
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              maxLength={120}
              placeholder="e.g. Summit Flattop Mountain"
              className={inputCls}
            />
          </label>

          <div className="flex flex-col gap-1">
            <div className="flex flex-wrap gap-1.5">
              {ADVENTURE_CATEGORIES.map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setCategory(c)}
                  aria-pressed={category === c}
                  className={`rounded-full border px-2.5 py-1 text-xs font-medium ${
                    category === c
                      ? "border-zinc-900 bg-zinc-900 text-white dark:border-zinc-50 dark:bg-zinc-50 dark:text-zinc-900"
                      : "border-zinc-300 hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-900"
                  }`}
                >
                  {CATEGORY_LABEL[c]}
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-col gap-3">
            <Check on={isEvent} set={setIsEvent}>
              It’s a race or another organized event
            </Check>
            {isEvent && (
              <>
                <label className="flex flex-col gap-1">
                  <span className={labelCls}>Its website</span>
                  <input
                    value={eventUrl}
                    onChange={(e) => setEventUrl(e.target.value)}
                    maxLength={300}
                    inputMode="url"
                    autoCapitalize="none"
                    placeholder="e.g. chicagomarathon.com"
                    className={inputCls}
                  />
                </label>
                <label className="flex flex-col gap-1">
                  <span className={labelCls}>Next date, if you know it</span>
                  <input type="date" value={eventOn} onChange={(e) => setEventOn(e.target.value)} className={`${inputCls} max-w-52`} />
                </label>
                {raceKeys.length > 0 && (
                  <div className="flex flex-wrap gap-1.5" role="group" aria-label="Distances">
                    {raceKeys.map((k) => {
                      const on = races.includes(k);
                      return (
                        <button
                          key={k}
                          type="button"
                          aria-pressed={on}
                          onClick={() => setRaces((l) => (on ? l.filter((x) => x !== k) : [...l, k]))}
                          className={`rounded-full border px-2.5 py-1 text-xs font-medium ${
                            on
                              ? "border-zinc-900 bg-zinc-900 text-white dark:border-zinc-50 dark:bg-zinc-50 dark:text-zinc-900"
                              : "border-zinc-300 hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-900"
                          }`}
                        >
                          {raceName(k)}
                        </button>
                      );
                    })}
                  </div>
                )}
              </>
            )}
          </div>

          <label className="flex flex-col gap-1">
            <span className={labelCls}>What is it?</span>
            <textarea
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              maxLength={4000}
              rows={3}
              placeholder="What you'll do, the route, what makes it worth it."
              className={inputCls}
            />
          </label>

          <div className="flex flex-col gap-1">
            <span className={labelCls}>Where</span>
            <div className="flex gap-2">
              <input
                value={locationLabel}
                onChange={(e) => setLocationLabel(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    if (locationLabel.trim().length >= 3) void find();
                  }
                }}
                maxLength={200}
                placeholder="Trailhead, park, or place name"
                className={inputCls}
              />
              <button
                type="button"
                onClick={() => void find()}
                disabled={searching || locationLabel.trim().length < 3}
                className={`${smallBtn} mt-1 shrink-0 self-start`}
              >
                {searching ? "Finding…" : "Find"}
              </button>
            </div>
            {results && (
              <ul className="flex flex-col overflow-hidden rounded-md border border-zinc-200 text-xs dark:border-zinc-800">
                {results.map((r, i) => (
                  <li key={i}>
                    <button
                      type="button"
                      onClick={() => pickPlace(r)}
                      className="w-full px-3 py-2 text-left hover:bg-zinc-100 dark:hover:bg-zinc-900"
                    >
                      {r.label}
                    </button>
                  </li>
                ))}
              </ul>
            )}
            <LocationMapLazy point={point} near={near} onPick={setPoint} />
            <span className="text-[11px] text-zinc-500">
              {point ? "Tap the map to move the pin." : "Find the place, or tap the map to drop a pin."}
            </span>
          </div>

          <div className="flex flex-col gap-1">
            {rated && (
              <div className="mb-2 flex flex-wrap gap-3">
                {(
                  [
                    ["Easiest part", skillMin, setSkillMin],
                    ["Hardest part", skillMax, setSkillMax],
                  ] as const
                ).map(([label, value, set]) => (
                  <label key={label} className="flex flex-col gap-1">
                    <span className={labelCls}>{label}</span>
                    <select
                      value={value ?? ""}
                      onChange={(e) => set(e.target.value === "" ? null : Number(e.target.value))}
                      className={inputCls}
                    >
                      <option value="">Not rated</option>
                      {rated.steps.map((s, i) => (
                        <option key={s.short} value={i + 1}>
                          {stepRange(rated, i + 1)}
                        </option>
                      ))}
                    </select>
                  </label>
                ))}
              </div>
            )}
            {/* The rest say how hard they are some other way; a drop zone takes anyone. */}
            <div className={`grid grid-cols-4 gap-1 ${ownScale(category) ? "hidden" : ""}`}>
              {ADVENTURE_SKILLS.map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => setSkill(s)}
                  aria-pressed={skill === s}
                  className={`rounded-md border px-1 py-1.5 text-xs font-medium ${
                    skill === s
                      ? "border-zinc-900 bg-zinc-900 text-white dark:border-zinc-50 dark:bg-zinc-50 dark:text-zinc-900"
                      : "border-zinc-300 hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-900"
                  }`}
                >
                  {SKILL_LABEL[s]}
                </button>
              ))}
            </div>
            <textarea
              value={skillNotes}
              onChange={(e) => setSkillNotes(e.target.value)}
              maxLength={1000}
              rows={2}
              placeholder="Skills needed (e.g. scrambling, glacier travel, comfortable with exposure)"
              className={inputCls}
            />
          </div>

          <PickList
            label="Gear"
            add="+ Add gear"
            picked={gear}
            nameOf={gearName}
            groups={[
              { name: "Any of these", items: NEEDS.filter((n) => !canTick(n.key)) },
              ...GEAR_GROUPS,
            ]}
            onChange={setOwnGear}
          />
          <PickList
            label="Certificates"
            add="+ Add a certificate"
            picked={certificates}
            nameOf={(kind) => certificateName({ kind })}
            groups={[{ name: "Certificates", items: CERTIFICATES }]}
            onChange={setCertificates}
          />

          <div className="flex flex-col gap-1">
            <span className={labelCls}>Also bring</span>
            {equipment.length > 0 && (
              <div className="flex flex-wrap gap-1">
                {equipment.map((e) => (
                  <span
                    key={e}
                    className="inline-flex items-center gap-1 rounded-full bg-zinc-100 px-2 py-0.5 text-xs dark:bg-zinc-800"
                  >
                    {e}
                    <button
                      type="button"
                      onClick={() => setEquipment((xs) => xs.filter((x) => x !== e))}
                      aria-label={`Remove ${e}`}
                      className="text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100"
                    >
                      ×
                    </button>
                  </span>
                ))}
              </div>
            )}
            <div className="flex gap-2">
              <input
                value={equipDraft}
                onChange={(e) => setEquipDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    addEquipment();
                  }
                }}
                placeholder="e.g. Headlamp, bear spray, sunscreen"
                className={inputCls}
              />
              <button type="button" onClick={addEquipment} className={`${smallBtn} mt-1 shrink-0 self-start`}>
                Add
              </button>
            </div>
          </div>

          {category === "climb" && (
            <label className="flex flex-col gap-1">
              <span className={labelCls}>Hardest grade</span>
              <select
                value={climbGrade}
                onChange={(e) => setClimbGrade(e.target.value)}
                className={`${inputCls} w-32`}
              >
                <option value="">Not said</option>
                {GRADES.map((g) => (
                  <option key={g}>{g}</option>
                ))}
              </select>
            </label>
          )}

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <label className="flex flex-col gap-1">
              <span className={labelCls}>Length</span>
              <span className="flex gap-1">
                <input
                  value={durValue}
                  onChange={(e) => setDurValue(e.target.value)}
                  inputMode="decimal"
                  placeholder="—"
                  className={inputCls}
                />
                <select
                  value={durUnit}
                  onChange={(e) => setDurUnit(e.target.value as DurUnit)}
                  aria-label="Length unit"
                  className="rounded-md border border-zinc-300 bg-white px-1 text-sm dark:border-zinc-700 dark:bg-zinc-900"
                >
                  <option value="min">min</option>
                  <option value="h">hours</option>
                  <option value="days">days</option>
                </select>
              </span>
            </label>
            <label className="flex flex-col gap-1">
              <span className={labelCls}>Distance</span>
              <span className="flex gap-1">
                <input
                  value={distValue}
                  onChange={(e) => setDistValue(e.target.value)}
                  inputMode="decimal"
                  placeholder="—"
                  className={inputCls}
                />
                <select
                  value={dUnit}
                  onChange={(e) => setDUnit(e.target.value as DistUnit)}
                  aria-label="Distance unit"
                  className="rounded-md border border-zinc-300 bg-white px-1 text-sm dark:border-zinc-700 dark:bg-zinc-900"
                >
                  <option value="km">km</option>
                  <option value="mi">mi</option>
                </select>
              </span>
            </label>
            <label className="flex flex-col gap-1">
              <span className={labelCls}>Elevation gain</span>
              <span className="flex gap-1">
                <input
                  value={elevValue}
                  onChange={(e) => setElevValue(e.target.value)}
                  inputMode="numeric"
                  placeholder="—"
                  className={inputCls}
                />
                <select
                  value={eUnit}
                  onChange={(e) => setEUnit(e.target.value as ElevUnit)}
                  aria-label="Elevation unit"
                  className="rounded-md border border-zinc-300 bg-white px-1 text-sm dark:border-zinc-700 dark:bg-zinc-900"
                >
                  <option value="m">m</option>
                  <option value="ft">ft</option>
                </select>
              </span>
            </label>
          </div>

          <label className="flex flex-col gap-1">
            <span className={labelCls}>People needed</span>
            <input
              value={minPeople}
              onChange={(e) => setMinPeople(e.target.value)}
              inputMode="numeric"
              className={`${inputCls} w-24`}
            />
          </label>

          <div className="flex flex-col gap-1">
            <span className={labelCls}>Do these first</span>
            {prereqs.length > 0 && (
              <ul className="flex flex-col gap-1">
                {prereqs.map((p) => (
                  <li key={p.id} className="flex items-center gap-2 text-sm">
                    <span className="min-w-0 flex-1 truncate">{nameById.get(p.id) ?? "Adventure"}</span>
                    <button
                      type="button"
                      onClick={() =>
                        setPrereqs((xs) =>
                          xs.map((x) =>
                            x.id === p.id
                              ? { ...x, kind: x.kind === "required" ? "recommended" : "required" }
                              : x
                          )
                        )
                      }
                      className={smallBtn}
                    >
                      {p.kind === "required" ? "Required" : "Recommended"}
                    </button>
                    <button
                      type="button"
                      onClick={() => setPrereqs((xs) => xs.filter((x) => x.id !== p.id))}
                      aria-label="Remove"
                      className="rounded-md p-1 text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-900"
                    >
                      ×
                    </button>
                  </li>
                ))}
              </ul>
            )}
            <input
              value={prereqQuery}
              onChange={(e) => setPrereqQuery(e.target.value)}
              placeholder="Search adventures to add"
              className={inputCls}
            />
            {prereqMatches.length > 0 && (
              <ul className="flex flex-col overflow-hidden rounded-md border border-zinc-200 text-sm dark:border-zinc-800">
                {prereqMatches.map((a) => (
                  <li key={a.id}>
                    <button
                      type="button"
                      onClick={() => {
                        setPrereqs((xs) => [...xs, { id: a.id, kind: "required" }]);
                        setPrereqQuery("");
                      }}
                      className="w-full px-3 py-2 text-left hover:bg-zinc-100 dark:hover:bg-zinc-900"
                    >
                      {a.name}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <label className="flex flex-col gap-1">
            <span className={labelCls}>Anything else useful</span>
            <textarea
              value={otherInfo}
              onChange={(e) => setOtherInfo(e.target.value)}
              maxLength={2000}
              rows={2}
              placeholder="Best season, permits, parking, water, hazards…"
              className={inputCls}
            />
          </label>

          {error && (
            <p role="alert" className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700 dark:bg-red-950 dark:text-red-300">
              {error}
            </p>
          )}
        </div>

        <div className="flex gap-2 border-t border-zinc-200 p-3 dark:border-zinc-800">
          <button
            type="button"
            onClick={onClose}
            disabled={pending}
            className="flex-1 rounded-md border border-zinc-300 px-3 py-2 text-sm font-medium hover:bg-zinc-100 disabled:opacity-50 dark:border-zinc-700 dark:hover:bg-zinc-900"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={save}
            disabled={pending}
            className="flex-1 rounded-md bg-zinc-900 px-3 py-2 text-sm font-medium text-white hover:bg-zinc-700 disabled:opacity-50 dark:bg-zinc-50 dark:text-zinc-900 dark:hover:bg-zinc-300"
          >
            {pending ? "Saving…" : suggesting ? "Send suggestion" : existing ? "Save" : "Submit"}
          </button>
        </div>
      </div>
    </div>
  );
}

/** What's picked as chips with an ×, and a menu to add more. */
function PickList({
  label,
  add,
  picked,
  nameOf,
  groups,
  onChange,
}: {
  label: string;
  add: string;
  picked: string[];
  nameOf: (key: string) => string;
  groups: ReadonlyArray<{ name: string; items: ReadonlyArray<{ key: string; name: string }> }>;
  onChange: (next: string[]) => void;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <span className={labelCls}>{label}</span>
      <div className="flex flex-wrap items-center gap-1.5">
        {picked.map((k) => (
          <span key={k} className="inline-flex items-center gap-1 rounded-full bg-zinc-100 px-2.5 py-1 text-xs dark:bg-zinc-800">
            {nameOf(k)}
            <button
              type="button"
              onClick={() => onChange(picked.filter((x) => x !== k))}
              aria-label={`Remove ${nameOf(k)}`}
              className="tap text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100"
            >
              ×
            </button>
          </span>
        ))}
        <select
          value=""
          aria-label={add}
          onChange={(e) => e.target.value && onChange([...picked, e.target.value])}
          className="rounded-md border border-zinc-300 bg-white px-2 py-1 text-xs dark:border-zinc-700 dark:bg-zinc-900"
        >
          <option value="">{add}</option>
          {groups.map((g) => (
            <optgroup key={g.name} label={g.name}>
              {g.items
                .filter((i) => !picked.includes(i.key))
                .map((i) => (
                  <option key={i.key} value={i.key}>
                    {i.name}
                  </option>
                ))}
            </optgroup>
          ))}
        </select>
      </div>
    </div>
  );
}
