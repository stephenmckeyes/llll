"use client";

// What happens when you complete something. Picking one shows it, and plays it if it has sound.

import { celebrate, setTheme, useTheme, type Theme } from "@/lib/ui/celebrate";

const OPTIONS: Array<{ value: Theme; label: string; hint: string }> = [
  { value: "confetti", label: "Confetti", hint: "A pop of confetti. No sound." },
  { value: "fireworks", label: "Fireworks", hint: "A bigger show, with sound." },
  { value: "plain", label: "Plain", hint: "Nothing extra." },
];

export function ThemePicker() {
  const theme = useTheme();
  return (
    <div className="grid gap-2 sm:grid-cols-3">
      {OPTIONS.map((o) => (
        <button
          key={o.value}
          type="button"
          aria-pressed={theme === o.value}
          onClick={() => {
            setTheme(o.value);
            celebrate();
          }}
          className={`flex flex-col items-start gap-1 rounded-md border px-3 py-3 text-left transition-colors ${
            theme === o.value
              ? "border-zinc-900 bg-zinc-100 dark:border-zinc-50 dark:bg-zinc-900"
              : "border-zinc-200 hover:bg-zinc-50 dark:border-zinc-800 dark:hover:bg-zinc-900"
          }`}
        >
          <span className="text-sm font-medium">{o.label}</span>
          <span className="text-xs text-zinc-500 dark:text-zinc-400">{o.hint}</span>
        </button>
      ))}
    </div>
  );
}
