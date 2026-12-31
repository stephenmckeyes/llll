// How many days the Day view renders around the chosen date. Every day is real
// markup with its own buttons, so this is what decides how heavy the home screen
// is; "Earlier days" / "Later days" at the ends load the next stretch.
export const DAY_VIEW_BACK = 30;
export const DAY_VIEW_AHEAD = 60;

// The same for the Week view, in weeks.
export const WEEK_VIEW_BACK = 6;
export const WEEK_VIEW_AHEAD = 12;

// Days written down as soon as an activity is added or changed. Day and Week near
// today never look past this, so the rest of the year can be added after the page
// is on the screen (see topUp in app/page.tsx). Keep it above both windows.
export const FILLED_AHEAD = 100;
