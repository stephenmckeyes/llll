// ---------------------------------------------------------------------------
// Which calendar links Mission's server will open (pure). Only the three big
// calendars' own addresses, so the server can't be pointed anywhere else.
// Anything else comes in as a file, which the browser reads itself.
// ---------------------------------------------------------------------------

const HOSTS: Array<{ host: RegExp; path: RegExp; wrong: string }> = [
  {
    host: /^(calendar|www)\.google\.com$/,
    path: /^\/calendar\/ical\/.+\.ics$/,
    wrong: "That's a link to the calendar's page. Copy the one called “Secret address in iCal format”, which ends in .ics.",
  },
  {
    host: /^outlook\.(live|office|office365)\.com$/,
    path: /\.ics$/,
    wrong: "That's a link to the calendar's page. Copy the one called ICS, which ends in .ics.",
  },
  {
    host: /^([a-z0-9-]+\.)*icloud\.com$/,
    path: /^\/published\//,
    wrong: "That's not a shared calendar. Copy the link from Share Link in the Calendar app.",
  },
];

export function calendarLink(raw: string): { url: string } | { error: string } {
  let url: URL;
  try {
    url = new URL(raw.trim().replace(/^webcals?:/i, "https:"));
  } catch {
    return { error: "That doesn't look like a link." };
  }
  const known = HOSTS.find((h) => h.host.test(url.hostname));
  if (url.protocol !== "https:" || url.port || url.username || url.password || !known) {
    return { error: "Links work from Google, Outlook and iCloud. For any other calendar, use its .ics file." };
  }
  if (!known.path.test(url.pathname)) return { error: known.wrong };
  return { url: url.href };
}
