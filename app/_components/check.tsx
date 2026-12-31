/** One checkbox with its words beside it, for a yes or no in a form. */
export function Check({
  on,
  set,
  children,
}: {
  on: boolean;
  set: (v: boolean) => void;
  children: React.ReactNode;
}) {
  return (
    <label className="flex min-h-10 w-fit cursor-pointer touch-manipulation select-none items-center gap-2.5 text-sm font-medium">
      <input
        type="checkbox"
        checked={on}
        onChange={(e) => set(e.target.checked)}
        className="h-5 w-5 shrink-0 accent-zinc-900 dark:accent-zinc-50"
      />
      {children}
    </label>
  );
}
