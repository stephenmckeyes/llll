-- 1. How each day with the food plan went (Levels, Nutrition). `score` is 0 to 1: on the plan,
--    a swap that was as good, part of it, or not at all. `swap` = which of the five things
--    about a swapped meal were true, so it can be opened again.
-- 2. One workout plan per person: a week, or a cycle of any length, rated on health alone.
--    `activity_id` is the single activity that shows each day's part on the calendar.
-- Both are private.
CREATE TABLE IF NOT EXISTS public.nutrition_days (
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  day date NOT NULL,
  score numeric(3,2) NOT NULL CHECK (score BETWEEN 0 AND 1),
  swap boolean[] CHECK (swap IS NULL OR cardinality(swap) = 5),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, day)
);

CREATE TABLE IF NOT EXISTS public.workout_plans (
  user_id uuid PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
  plan jsonb NOT NULL,
  activity_id uuid REFERENCES public.activities(id) ON DELETE SET NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS workout_plans_activity_idx ON public.workout_plans (activity_id);

ALTER TABLE public.nutrition_days ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.workout_plans ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS nutrition_days_own ON public.nutrition_days;
CREATE POLICY nutrition_days_own ON public.nutrition_days FOR ALL TO authenticated
  USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());
DROP POLICY IF EXISTS workout_plans_own ON public.workout_plans;
CREATE POLICY workout_plans_own ON public.workout_plans FOR ALL TO authenticated
  USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());
REVOKE ALL ON public.nutrition_days, public.workout_plans FROM anon, public;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.nutrition_days, public.workout_plans TO authenticated;
