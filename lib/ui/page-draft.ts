// What's filled in so far on a page of several steps, kept in this tab while it's open.
//
// An update that goes live while someone is filling it in makes the page reload itself after the
// next save, and a phone can drop a page you switched away from. Both used to send people back to
// the start: a friend of the user's pressed Put it on my calendar and the page "closed" (Dec 31).
//
// Leaving the normal way forgets it. So it only comes back when this very page was loaded again.

const MAX_AGE = 30 * 60_000;

/** The same address however its spaces are written: a reload turns %20 into +. */
const plain = (url: string) => {
  const u = new URL(url, "http://x");
  return `${u.pathname}?${new URLSearchParams(u.search)}`;
};

export const packDraft = (state: unknown, url: string, version: number, now: number) => JSON.stringify({ state, url: plain(url), version, at: now });

/** Null when there's none, it's for another address, it's old, or this version can't read it. */
export function openDraft<T>(raw: string | null, url: string, version: number, now: number): T | null {
  if (!raw) return null;
  try {
    const d = JSON.parse(raw) as { state: T; url: string; version: number; at: number };
    return d.version === version && d.url === plain(url) && now - d.at < MAX_AGE ? d.state : null;
  } catch {
    return null;
  }
}

/** Raise `version` whenever what's kept changes shape: the page that reads it can be newer. */
export function pageDraft<T>(key: string, version: number) {
  // Read once, as the page loads and before anything is written over it.
  let found: T | null = null;
  if (typeof window !== "undefined") {
    try {
      const loaded = performance.getEntriesByType("navigation")[0]?.name ?? location.href;
      found = openDraft<T>(sessionStorage.getItem(key), loaded, version, Date.now());
    } catch {
      // No storage here (private window): it just won't come back.
    }
  }
  return {
    found: () => found,
    keep(state: T) {
      try {
        sessionStorage.setItem(key, packDraft(state, location.href, version, Date.now()));
      } catch {}
    },
    forget() {
      found = null;
      try {
        sessionStorage.removeItem(key);
      } catch {}
    },
  };
}
