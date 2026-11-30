-- 0093 — value-based goals.
--
-- A goal (0083: goal_target + goal_period) used to count completed
-- occurrences. With structured completions (0092) it can instead SUM a
-- logged number in the period — "20 km per week" from a Form's Number
-- question, "100 reps per week" from a Workout exercise:
--   goal_metric NULL         — count completions (unchanged)
--   goal_metric 'f:<fieldId>'    — sum a form Number answer
--   goal_metric 'x:<exerciseId>' — sum a workout exercise's reps / seconds
-- The ids are the stable field / exercise ids from entry_schema.

ALTER TABLE public.activities
  ADD COLUMN IF NOT EXISTS goal_metric text;

ALTER TABLE public.activities
  DROP CONSTRAINT IF EXISTS activities_goal_metric_valid;
ALTER TABLE public.activities
  ADD CONSTRAINT activities_goal_metric_valid
  CHECK (goal_metric IS NULL OR goal_metric ~ '^[fx]:[A-Za-z0-9_-]{1,40}$');

NOTIFY pgrst, 'reload schema';
