// ---------------------------------------------------------------------------
// The last thing in a finished review: one quote, picked for how it went. It's shown
// without saying why, so it feels like it just came up. docs/QUOTES.md is this list for
// reading, with a source for every line (tests/quotes.test.ts keeps the two the same).
// Every one was checked against the text itself, or a trusted page that quotes it. Bible verses
// are the King James Version.
// Two are by people alive today; those stay one short line each, because their books
// aren't free to copy. Pure + tested.
// ---------------------------------------------------------------------------

import { rateOf, type Cadence, type Review } from "./reviews";

export const WHEN = {
  start: "Nothing got done, or nothing was planned",
  comeback: "A good one after a rough one",
  fell: "A clear drop from the last one",
  low: "Under half got done",
  full: "Too much was planned to get done",
  rose: "A clear step up from the last one",
  great: "85% or more got done",
  steady: "Anything between",
  outside: "It went all right, with no adventures",
  newyear: "The week that ends around New Year, and December’s review",
  spring: "The last full week of March",
  autumn: "The last full week of September",
  thanks: "Thanksgiving week, and November’s review",
  christmas: "The week of Christmas, unless New Year’s has it",
  year: "The yearly review",
} as const;
export type When = keyof typeof WHEN;

export type Quote = { text: string; by: string; from: string; when: When };

const q = (when: When, by: string, from: string, text: string): Quote => ({ when, by, from, text });

/** At least five together for each of the usual ones: a week only picks from every fourth (`quoteFor`). */
export const QUOTES: Quote[] = [
  // Starting again
  q("start", "Theodore Roosevelt", "quoting Bill Widener in his autobiography, 1913", "Do what you can, with what you’ve got, where you are."),
  q("start", "Lao Tzu", "Tao Te Ching, 64", "The journey of a thousand li commenced with a single step."),
  q("start", "The Bible", "Zechariah 4:10", "For who hath despised the day of small things?"),
  q("start", "The Bible", "Lamentations 3:22–23", "His compassions fail not. They are new every morning: great is thy faithfulness."),
  q("start", "Henry Wadsworth Longfellow", "A Psalm of Life, 1838", "Let us, then, be up and doing, with a heart for any fate; still achieving, still pursuing, learn to labor and to wait."),
  // Back after a rough one
  q("comeback", "The Bible", "Proverbs 24:16", "For a just man falleth seven times, and riseth up again."),
  q("comeback", "Ralph Waldo Emerson", "Compensation, 1841", "Our strength grows out of our weakness."),
  q("comeback", "Helen Keller", "Optimism, 1903", "Although the world is full of suffering, it is full also of the overcoming of it."),
  q("comeback", "Booker T. Washington", "Up from Slavery, 1901", "Success is to be measured not so much by the position that one has reached in life as by the obstacles which he has overcome while trying to succeed."),
  q("comeback", "Alfred, Lord Tennyson", "Ulysses, 1842", "That which we are, we are; one equal temper of heroic hearts, made weak by time and fate, but strong in will to strive, to seek, to find, and not to yield."),
  // A step down
  q("fell", "St. Francis de Sales", "in Camus, The Spirit of St. Francis de Sales", "Have patience with every one, but especially with yourself. I mean, do not be over-troubled about your imperfections, but always have courage enough at once to rise up again when you fall into any of them."),
  q("fell", "The Bible", "Philippians 3:13–14", "This one thing I do, forgetting those things which are behind, and reaching forth unto those things which are before, I press toward the mark."),
  q("fell", "Theodore Roosevelt", "Citizenship in a Republic, 1910", "It is not the critic who counts… The credit belongs to the man who is actually in the arena… who errs, who comes short again and again, because there is no effort without error and shortcoming."),
  q("fell", "Marcus Aurelius", "Meditations, 5.20", "The mind converts and changes every hindrance to its activity into an aid… and that which is an obstacle on the road helps us on this road."),
  q("fell", "The Bible", "Romans 5:3–4", "Tribulation worketh patience; and patience, experience; and experience, hope."),
  // Under half
  q("low", "The Bible", "Galatians 6:9", "And let us not be weary in well doing: for in due season we shall reap, if we faint not."),
  q("low", "Seneca", "Letters to Lucilius, 104", "Our lack of confidence is not the result of difficulty; the difficulty comes from our lack of confidence."),
  q("low", "Abraham Lincoln", "Letter to Isham Reavis, 1855", "Always bear in mind that your own resolution to succeed is more important than any other one thing."),
  q("low", "The Bible", "Isaiah 40:31", "They that wait upon the Lord shall renew their strength; they shall mount up with wings as eagles; they shall run, and not be weary; and they shall walk, and not faint."),
  q("low", "Marcus Aurelius", "Meditations, 5.1", "In the morning when thou risest unwillingly, let this thought be present: I am rising to the work of a human being."),
  q("low", "Chris Williamson", "3 Minute Monday, 2020", "Don’t pray for talent or motivation, pray for the strength to keep going."),
  q("low", "Henry David Thoreau", "Walden, 1854", "I know of no more encouraging fact than the unquestionable ability of man to elevate his life by a conscious endeavor."),
  q("low", "St. Teresa of Ávila", "translated by Longfellow", "Let nothing disturb thee, nothing affright thee; all things are passing; God never changeth; patient endurance attaineth to all things."),
  q("low", "The Bible", "Joshua 1:9", "Be strong and of a good courage; be not afraid, neither be thou dismayed: for the Lord thy God is with thee whithersoever thou goest."),
  // Too much planned
  q("full", "Henry David Thoreau", "Walden, 1854", "Our life is frittered away by detail… I say, let your affairs be as two or three, and not a hundred or a thousand."),
  q("full", "The Bible", "Matthew 11:28", "Come unto me, all ye that labour and are heavy laden, and I will give you rest."),
  q("full", "Dwight D. Eisenhower", "Speech in Washington, 1957", "Plans are worthless, but planning is everything."),
  q("full", "The Bible", "Ecclesiastes 3:1", "To every thing there is a season, and a time to every purpose under the heaven."),
  q("full", "St. Augustine", "Confessions, 1.1", "Thou madest us for Thyself, and our heart is restless, until it repose in Thee."),
  // A step up
  q("rose", "Confucius", "Analects, 9.18", "It may be compared to throwing down the earth on the level ground. Though but one basketful is thrown at a time, the advancing with it is my own going forward."),
  q("rose", "George Washington", "Letter to Philip Schuyler, 1775", "Perseverance and spirit have done wonders in all ages."),
  q("rose", "Frederick Douglass", "West India Emancipation, 1857", "If there is no struggle there is no progress."),
  q("rose", "St. John Henry Newman", "The Development of Christian Doctrine, 1845", "To live is to change, and to be perfect is to have changed often."),
  q("rose", "The Bible", "Hebrews 12:1", "Let us run with patience the race that is set before us."),
  q("rose", "Henry David Thoreau", "Walden, 1854", "If one advances confidently in the direction of his dreams, and endeavors to live the life which he has imagined, he will meet with a success unexpected in common hours."),
  q("rose", "Epictetus", "Discourses, 1.15", "Nothing great is produced suddenly, since not even the grape or the fig is."),
  // A very good one
  q("great", "Will Durant", "on Aristotle, The Story of Philosophy, 1926", "We are what we repeatedly do. Excellence, then, is not an act but a habit."),
  q("great", "The Bible", "Luke 12:48", "For unto whomsoever much is given, of him shall be much required."),
  q("great", "John F. Kennedy", "Rice University, 1962", "We choose to go to the moon in this decade and do the other things, not because they are easy, but because they are hard."),
  q("great", "Marcus Aurelius", "Meditations, 10.16", "No longer talk at all about the kind of man that a good man ought to be, but be such."),
  q("great", "The Bible", "Ecclesiastes 9:10", "Whatsoever thy hand findeth to do, do it with thy might."),
  q("great", "William James", "The Principles of Psychology, 1890", "Keep the faculty of effort alive in you by a little gratuitous exercise every day."),
  q("great", "Theodore Roosevelt", "The Strenuous Life, 1899", "Far better it is to dare mighty things, to win glorious triumphs, even though checkered by failure, than to take rank with those poor spirits who neither enjoy much nor suffer much, because they live in the gray twilight that knows not victory nor defeat."),
  q("great", "The Bible", "Luke 16:10", "He that is faithful in that which is least is faithful also in much."),
  q("great", "William Shakespeare", "Troilus and Cressida", "Things won are done; joy’s soul lies in the doing."),
  // Between
  q("steady", "Benjamin Franklin", "The Way to Wealth, 1758", "Stick to it steadily, and you will see great effects; for constant dropping wears away stones… and little strokes fell great oaks."),
  q("steady", "William James", "The Principles of Psychology, 1890", "Never suffer an exception to occur till the new habit is securely rooted in your life."),
  q("steady", "The Bible", "1 Corinthians 9:24", "Know ye not that they which run in a race run all, but one receiveth the prize? So run, that ye may obtain."),
  q("steady", "Roald Amundsen", "The South Pole, 1912", "Victory awaits him who has everything in order — luck, people call it."),
  q("steady", "David Goggins", "Can’t Hurt Me, 2018", "Don’t stop when you’re tired. Stop when you’re done."),
  q("steady", "Aristotle", "Nicomachean Ethics, 1.7", "As it is not one swallow or one fine day that makes a spring, so it is not one day or a short time that makes a man blessed and happy."),
  q("steady", "The Bible", "Ecclesiastes 4:9–10", "Two are better than one; because they have a good reward for their labour. For if they fall, the one will lift up his fellow."),
  q("steady", "Thomas Jefferson", "Letter to his daughter Martha, 1787", "It is wonderful how much may be done, if we are always doing."),
  q("steady", "William Ernest Henley", "Invictus, 1875", "It matters not how strait the gate, how charged with punishments the scroll, I am the master of my fate: I am the captain of my soul."),
  // No adventures
  q("outside", "John Muir", "Our National Parks, 1901", "Climb the mountains and get their good tidings. Nature’s peace will flow into you as sunshine flows into trees."),
  q("outside", "The Bible", "Psalm 121:1–2", "I will lift up mine eyes unto the hills, from whence cometh my help. My help cometh from the Lord, which made heaven and earth."),
  q("outside", "Thomas Jefferson", "Letter to Peter Carr, 1785", "Walking is the best possible exercise. Habituate yourself to walk very far."),
  q("outside", "Theodore Roosevelt", "African Game Trails, 1910", "There are no words that can tell the hidden spirit of the wilderness, that can reveal its mystery, its melancholy, and its charm."),
  q("outside", "The Bible", "Psalm 19:1", "The heavens declare the glory of God; and the firmament sheweth his handywork."),
  // Time of year
  q("newyear", "Alfred, Lord Tennyson", "In Memoriam, 1850", "Ring out the old, ring in the new, ring, happy bells, across the snow: the year is going, let him go; ring out the false, ring in the true."),
  q("newyear", "The Bible", "Isaiah 43:19", "Behold, I will do a new thing; now it shall spring forth; shall ye not know it?"),
  q("spring", "The Bible", "Song of Solomon 2:11–12", "For, lo, the winter is past, the rain is over and gone; the flowers appear on the earth; the time of the singing of birds is come."),
  q("autumn", "The Bible", "2 Corinthians 9:6", "He which soweth sparingly shall reap also sparingly; and he which soweth bountifully shall reap also bountifully."),
  q("thanks", "Abraham Lincoln", "Thanksgiving Proclamation, 1863", "The year that is drawing towards its close has been filled with the blessings of fruitful fields and healthful skies."),
  q("thanks", "The Bible", "1 Thessalonians 5:16–18", "Rejoice evermore. Pray without ceasing. In every thing give thanks."),
  q("christmas", "The Bible", "Isaiah 9:2", "The people that walked in darkness have seen a great light."),
  // The whole year
  q("year", "The Bible", "Psalm 90:12", "So teach us to number our days, that we may apply our hearts unto wisdom."),
  q("year", "The Bible", "2 Timothy 4:7", "I have fought a good fight, I have finished my course, I have kept the faith."),
  q("year", "Henry Wadsworth Longfellow", "A Psalm of Life, 1838", "Lives of great men all remind us we can make our lives sublime, and, departing, leave behind us footprints on the sands of time."),
];

/** What else fits, so nobody hears the same few all year. */
export const ALSO: Partial<Record<When, When[]>> = {
  start: ["low"],
  comeback: ["rose"],
  fell: ["low"],
  low: ["fell", "start"],
  full: ["low"],
  rose: ["steady"],
  great: ["rose"],
  steady: ["rose"],
};

const CLEAR_RISE = 10;
const CLEAR_DROP = 15;
/** More than this a day, and less than this done: the plan is the problem. */
const FULL_DAY = 8;
const FULL_RATE = 60;

/** Weeks, months, quarters… since 1970: the next one is always one more. */
function numberOf(cadence: Cadence, start: string): number {
  const [y, m] = start.split("-").map(Number);
  if (cadence === "week") return Math.round((Date.parse(`${start}T00:00:00Z`) / 86_400_000 + 3) / 7);
  const months = (y - 1970) * 12 + m - 1;
  return months / { month: 1, quarter: 3, half: 6, year: 12 }[cadence];
}

/** One week of each. Months only have two: the rest would say the same as the week they end with. */
function season(cadence: Cadence, end: string): When | null {
  const day = end.slice(5);
  if (cadence === "week") {
    const weeks: Array<[When, string, string]> = [["spring", "03-25", "03-31"], ["autumn", "09-24", "09-30"], ["thanks", "11-25", "12-01"], ["christmas", "12-25", "12-29"]];
    if (day >= "12-30" || day <= "01-05") return "newyear";
    return weeks.find(([, a, b]) => day >= a && day <= b)?.[0] ?? null;
  }
  if (cadence !== "month") return null;
  return day === "11-30" ? "thanks" : day === "12-31" ? "newyear" : null;
}

export function whenFor(r: Review): When {
  const { cadence, end } = r.period;
  if (cadence === "year") return "year";
  const at = season(cadence, end);
  if (at) return at;
  const rate = rateOf(r.total);
  if (rate === null || r.total.done === 0) return "start";
  const prev = r.total.prev ? rateOf(r.total.prev) : null;
  if (r.total.planned / r.total.days >= FULL_DAY && rate < FULL_RATE) return "full";
  if (prev !== null && prev < 50 && rate >= 60) return "comeback";
  if (rate < 50) return "low";
  if (prev !== null && prev - rate >= CLEAR_DROP) return "fell";
  if (prev !== null && rate - prev >= CLEAR_RISE) return "rose";
  return rate >= 85 ? "great" : "steady";
}

/** The same review always ends with the same one. Each week picks from a different quarter of the
 *  list, so none comes back within four, however the weeks go. */
export function quoteFor(r: Review): Quote {
  const when = whenFor(r);
  const own = QUOTES.filter((x) => x.when === when);
  const also = ALSO[when];
  // The month's isn't the one its last week just had.
  if (!also) return own[(Number(r.period.start.slice(0, 4)) + (r.period.cadence === "month" ? 1 : 0)) % own.length];
  const well = when === "rose" || when === "great" || when === "steady";
  const fits = new Set<When>([when, ...also, ...(well && r.adventures.length === 0 ? (["outside"] as const) : [])]);
  const n = numberOf(r.period.cadence, r.period.start);
  const list = QUOTES.filter((x, i) => i % 4 === n % 4 && fits.has(x.when));
  return list[Math.floor(n / 4) % list.length];
}
