/** Asks before marking something that's still to come. */
export const confirmEarly = (day: string, what: "done" | "missed"): boolean =>
  window.confirm(
    `This is for ${new Date(`${day}T12:00:00`).toLocaleDateString("en-US", { weekday: "long", month: "short", day: "numeric" })}. Mark it ${what} already?`
  );
