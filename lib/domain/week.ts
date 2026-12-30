import { endOfWeek, format, startOfWeek } from "date-fns";

/** The Monday and Sunday around a day (all YYYY-MM-DD). */
export function weekOf(day: string): [string, string] {
  const [y, m, d] = day.split("-").map(Number);
  const date = new Date(y, m - 1, d);
  return [
    format(startOfWeek(date, { weekStartsOn: 1 }), "yyyy-MM-dd"),
    format(endOfWeek(date, { weekStartsOn: 1 }), "yyyy-MM-dd"),
  ];
}
