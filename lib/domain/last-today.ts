// The one thing still left today, when everything else is done: completing it gets the bigger
// celebration. "3 times a week" has all week, and an overdue one belongs to another day, so
// neither counts. Nothing when something was missed, or when it's the only thing today.

type Planned = { id: string; scheduled_for: string; activity: { rhythm: { type: string } } };

export function lastToday(
  today: string,
  onToday: readonly Planned[],
  resolved: ReadonlyMap<string, "completed" | "missed">,
  already: { completed: number; missed: number }
): string | null {
  const planned = onToday.filter((i) => i.scheduled_for === today && i.activity.rhythm.type !== "frequency");
  const left = planned.filter((i) => !resolved.has(i.id));
  if (left.length !== 1 || already.missed > 0) return null;
  if (planned.some((i) => resolved.get(i.id) === "missed")) return null;
  return planned.length + already.completed > 1 ? left[0].id : null;
}
