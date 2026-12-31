// The small drawings in front of each Settings row, in the same line as the bottom bar's icons.

const PATHS: Record<string, React.ReactNode> = {
  account: <><circle cx="12" cy="8" r="3.5" /><path d="M5 20c0-3.6 3-6 7-6s7 2.4 7 6" /></>,
  timezone: <><circle cx="12" cy="12" r="8.5" /><path d="M12 7v5l3.5 2" /></>,
  appearance: <><circle cx="12" cy="12" r="3.5" /><path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6 7 7M17 17l1.4 1.4M18.4 5.6 17 7M7 17l-1.4 1.4" /></>,
  "add-activity": <><rect x="4" y="4" width="16" height="16" rx="3" /><path d="M12 8.5v7M8.5 12h7" /></>,
  calendar: <><rect x="4" y="5" width="16" height="15" rx="2" /><path d="M4 10h16M8.5 3v4M15.5 3v4" /></>,
  city: <><path d="M12 21c4-4.6 6.5-8 6.5-11.2a6.5 6.5 0 1 0-13 0C5.5 13 8 16.4 12 21z" /><circle cx="12" cy="9.8" r="2.3" /></>,
  notifications: <><path d="M18 16v-5a6 6 0 0 0-12 0v5l-2 2h16z" /><path d="M10 20.5a2 2 0 0 0 4 0" /></>,
  reviews: <><path d="M4 19h16" /><path d="m5 15 4-5 3.5 3L19 6" /></>,
  tags: <><path d="M4 12V5a1 1 0 0 1 1-1h7l8 8-8 8z" /><circle cx="8.5" cy="8.5" r="1.2" /></>,
  streaks: <path d="M12 21c3.6 0 6-2.3 6-5.6 0-4-3.7-5.4-3.7-9.4C11 7.2 9.5 9.8 9.7 12.2 8.8 11.7 8.3 11 8 10c-1.3 1.5-2 3.4-2 5.3C6 18.7 8.4 21 12 21z" />,
  data: <><path d="M12 4v11M7.5 11l4.5 4.5 4.5-4.5" /><path d="M5 20h14" /></>,
  feedback: <path d="M5 5h14a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1h-7l-4 4v-4H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1z" />,
};

export function TileIcon({ name }: { name: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
      className="h-6 w-6 shrink-0 text-emerald-700 dark:text-emerald-400"
    >
      {PATHS[name]}
    </svg>
  );
}
