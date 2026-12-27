/** Today as YYYY-MM-DD in a time zone (UTC when missing or unknown). */
export function todayInTimeZone(tz: string | null | undefined): string {
  try {
    return new Intl.DateTimeFormat("en-CA", { timeZone: tz || "UTC" }).format(new Date());
  } catch {
    return new Date().toISOString().slice(0, 10);
  }
}
