// A logged workout was saved: the popup (gains-popup.tsx) looks up what it changed.

export const GAINS_EVENT = "mission:gains";
/** Null takes it away again, when the day is undone. */
export const showGains = (completionId: string | null) =>
  window.dispatchEvent(new CustomEvent<string | null>(GAINS_EVENT, { detail: completionId }));
