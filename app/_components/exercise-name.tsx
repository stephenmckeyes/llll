"use client";

// What an exercise is: type it, or open the list with the arrow. The list is the
// exercises that count toward a level; anything else can still be typed.

import { useId, useMemo, useRef, useState } from "react";

import type { CardioType } from "@/lib/domain/cardio";
import { AREAS, LIFTS, searchLifts } from "@/lib/domain/strength";

/** Ideas for the ones measured by distance. */
const CARDIO_IDEAS: Record<CardioType, string[]> = {
  run: ["Easy run", "Long run", "Steady run", "Intervals", "Sprints", "Hill repeats"],
  hike: ["Walk", "Hike", "Hike with a pack", "Stairs"],
  bike: ["Easy ride", "Long ride", "Intervals", "Hill repeats"],
  swim: ["Easy swim", "Long swim", "Intervals"],
  ski: ["Easy ski", "Long ski", "Intervals"],
};
const SHOWN = 8;

export function ExerciseName({
  value,
  onChange,
  type,
  placeholder,
  label,
  className,
}: {
  value: string;
  onChange: (name: string) => void;
  type: CardioType | null;
  placeholder: string;
  label: string;
  className: string;
}) {
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  /** "all" = opened with the arrow, whatever is typed. */
  const [open, setOpen] = useState<"all" | "typed" | null>(null);
  const [at, setAt] = useState(-1);
  const groups = useMemo((): Array<{ name: string | null; items: string[] }> => {
    if (!open) return [];
    if (type) {
      const q = open === "typed" ? value.trim().toLowerCase() : "";
      const items = CARDIO_IDEAS[type].filter((n) => n.toLowerCase().includes(q) && n !== value);
      return items.length ? [{ name: null, items }] : [];
    }
    if (open === "all")
      return AREAS.map((a) => ({ name: a.name, items: LIFTS.filter((l) => l.main[0] === a.key).map((l) => l.name) }));
    if (!value.trim()) return [];
    const items = searchLifts(value).slice(0, SHOWN).map((l) => l.name);
    return items.length && items[0] !== value ? [{ name: null, items }] : [];
  }, [open, type, value]);
  const flat = groups.flatMap((g) => g.items);
  const shown = flat.length > 0;
  const close = () => {
    setOpen(null);
    setAt(-1);
  };
  const pick = (name: string) => {
    onChange(name);
    close();
  };
  let n = -1;
  return (
    <div
      className="relative min-w-0 flex-1"
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) close();
      }}
    >
      <input
        ref={input}
        role="combobox"
        aria-expanded={shown}
        aria-controls={id}
        aria-activedescendant={at >= 0 && shown ? `${id}-${at}` : undefined}
        aria-autocomplete="list"
        aria-label={label}
        autoComplete="off"
        value={value}
        maxLength={80}
        placeholder={placeholder}
        onChange={(e) => {
          onChange(e.target.value);
          setOpen("typed");
          setAt(-1);
        }}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown" || e.key === "ArrowUp") {
            e.preventDefault();
            if (!shown) return setOpen(value.trim() ? "typed" : "all");
            const to = e.key === "ArrowDown" ? Math.min(at + 1, flat.length - 1) : Math.max(at - 1, 0);
            setAt(to);
            document.getElementById(`${id}-${to}`)?.scrollIntoView({ block: "nearest" });
          } else if (e.key === "Enter" && shown && at >= 0) {
            e.preventDefault();
            pick(flat[at]);
          } else if (e.key === "Escape" && shown) {
            e.stopPropagation();
            close();
          }
        }}
        className={`${className} pr-9`}
      />
      <button
        type="button"
        tabIndex={-1}
        aria-label="Show exercises"
        // Keeps the keyboard down: this is for picking, not typing.
        onPointerDown={(e) => e.preventDefault()}
        onClick={() => (shown ? close() : setOpen("all"))}
        className="absolute inset-y-0 right-0 flex w-9 items-center justify-center text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100"
      >
        <svg viewBox="0 0 12 12" aria-hidden className={`h-3 w-3 ${shown ? "rotate-180" : ""}`}>
          <path d="M2 4l4 4 4-4" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </button>
      {shown && (
        <div
          id={id}
          role="listbox"
          aria-label="Exercises"
          tabIndex={-1}
          className="absolute inset-x-0 top-full z-30 mt-1 max-h-64 overflow-y-auto rounded-lg border border-zinc-300 bg-white py-1 shadow-lg dark:border-zinc-700 dark:bg-zinc-900"
        >
          {groups.map((g) => (
            <div key={g.name ?? ""} role="group" aria-label={g.name ?? undefined}>
              {g.name && <p aria-hidden className="px-3 pb-0.5 pt-2 text-xs text-zinc-500">{g.name}</p>}
              {g.items.map((name) => {
                n++;
                const i = n;
                return (
                  <button
                    key={name}
                    id={`${id}-${i}`}
                    type="button"
                    role="option"
                    aria-selected={name === value}
                    tabIndex={-1}
                    onPointerDown={(e) => e.preventDefault()}
                    onClick={() => pick(name)}
                    className={`flex min-h-10 w-full items-center px-3 text-left text-sm hover:bg-zinc-100 dark:hover:bg-zinc-800 ${
                      i === at ? "bg-zinc-100 dark:bg-zinc-800" : ""
                    } ${name === value ? "font-semibold" : ""}`}
                  >
                    {name}
                  </button>
                );
              })}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
