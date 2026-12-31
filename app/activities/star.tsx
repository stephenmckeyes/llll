/** Keeps an activity at the top of Total View. */
export function Star({ on, name, onChange }: { on: boolean; name: string; onChange: (on: boolean) => void }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      aria-label={`Star ${name}`}
      onClick={() => onChange(!on)}
      className={`flex h-11 w-11 shrink-0 touch-manipulation items-center justify-center rounded-md hover:bg-zinc-100 dark:hover:bg-zinc-900 ${
        on ? "text-amber-600 dark:text-amber-400" : "text-zinc-400 dark:text-zinc-500"
      }`}
    >
      <svg
        viewBox="0 0 24 24"
        aria-hidden
        className="h-6 w-6"
        fill={on ? "currentColor" : "none"}
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinejoin="round"
      >
        <path d="M12 3.6l2.6 5.3 5.8.8-4.2 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8-4.2-4.1 5.8-.8z" />
      </svg>
    </button>
  );
}
