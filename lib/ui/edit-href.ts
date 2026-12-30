/** Where Edit goes: the edit page, with the day it was opened from and the way back.
 *  Called on a tap, so it can read the address. */
export function editHref(activityId: string, day?: { id: string; scheduled_for: string }): string {
  const here = new URL(window.location.href);
  // The Day view opens on the date in its address, so come back to this day, not to today.
  if (day && here.pathname === "/" && (here.searchParams.get("view") ?? "day") === "day") {
    here.searchParams.set("view", "day");
    here.searchParams.set("date", day.scheduled_for);
  }
  const query = new URLSearchParams({ ...(day ? { on: day.id } : {}), back: here.pathname + here.search });
  return `/activities/${activityId}/edit?${query}`;
}
