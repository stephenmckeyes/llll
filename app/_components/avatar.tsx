// A person or a group as a round (or square) patch of color with their initials. The color
// comes from their id, so it's the same everywhere and never needs choosing. With `day`,
// a ring around it fills up as they get through the day they share with you.

const PATCHES = [
  "bg-[#cfe3ee] text-[#17405a] dark:bg-[#1d3a4b] dark:text-[#bcdcee]", // lake
  "bg-[#f4dfae] text-[#5a4209] dark:bg-[#4a3a12] dark:text-[#f0d694]", // larch
  "bg-[#e5d6ec] text-[#4d2a5e] dark:bg-[#3e2a49] dark:text-[#dcc6e6]", // heather
  "bg-[#f3d3c4] text-[#6b2f16] dark:bg-[#4d2a1b] dark:text-[#f0c4af]", // clay
  "bg-[#d6e6c3] text-[#35501a] dark:bg-[#2f421b] dark:text-[#cbe0b1]", // moss
  "bg-[#cde8df] text-[#14503c] dark:bg-[#1b4236] dark:text-[#b5dfd0]", // alder
  "bg-[#f3d0d8] text-[#6d1f35] dark:bg-[#4c2230] dark:text-[#efbfca]", // fireweed
  "bg-[#d9dfe6] text-[#2f3f52] dark:bg-[#2c3744] dark:text-[#ccd6e2]", // scree
];

const SIZES = {
  sm: "h-8 w-8 text-xs",
  md: "h-12 w-12 text-base",
  lg: "h-16 w-16 text-xl",
};

function patchOf(id: string): string {
  let n = 0;
  for (let i = 0; i < id.length; i++) n = (n * 31 + id.charCodeAt(i)) >>> 0;
  return PATCHES[n % PATCHES.length];
}

function initialsOf(name: string): string {
  const firsts = name.split(/\s+/).flatMap((word) => word.match(/[\p{L}\p{N}]/u)?.[0] ?? []);
  return (firsts.length > 1 ? firsts[0] + firsts[firsts.length - 1] : (firsts[0] ?? "?")).toUpperCase();
}

export function Avatar({
  id,
  name,
  size = "md",
  square = false,
  day,
}: {
  id: string;
  name: string;
  size?: keyof typeof SIZES;
  /** Groups are square, people are round. */
  square?: boolean;
  /** Today's shared count; the numbers themselves are shown beside it. Null = none shared,
   *  with the ring's room kept so names in a list line up. */
  day?: { completed: number; total: number } | null;
}) {
  const share = day && day.total > 0 ? Math.min(1, day.completed / day.total) : null;
  return (
    <span aria-hidden className={`relative inline-flex shrink-0 ${day === undefined ? "" : "p-1"}`}>
      {share !== null && (
        <svg viewBox="0 0 48 48" fill="none" strokeWidth="2.5" className="absolute inset-0 h-full w-full -rotate-90">
          <circle cx="24" cy="24" r="22.5" className="stroke-zinc-200 dark:stroke-zinc-800" />
          {share > 0 && (
            <circle
              cx="24"
              cy="24"
              r="22.5"
              pathLength={100}
              strokeDasharray={`${Math.round(share * 100)} 100`}
              strokeLinecap="round"
              className="stroke-emerald-600 dark:stroke-emerald-400"
            />
          )}
        </svg>
      )}
      <span
        className={`font-display flex select-none items-center justify-center font-semibold ${SIZES[size]} ${
          square ? "rounded-xl" : "rounded-full"
        } ${patchOf(id)}`}
      >
        {initialsOf(name)}
      </span>
    </span>
  );
}
