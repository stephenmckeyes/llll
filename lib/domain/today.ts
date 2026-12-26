// What get_my_today returns (migration 0105): the activities on for today that
// aren't done yet. Shared by /today, /api/today and the service worker.

export type TodayItem = {
  instance: string;
  name: string;
  /** "Today at 8:00 AM · 1 of 2 done" */
  body: string;
  done: number;
  target: number;
  /** Has a form or workout to fill in. */
  needsEntry: boolean;
  /** One tap completes it. */
  canComplete: boolean;
};

export type Today = { day: string; notify: boolean; items: TodayItem[] };
