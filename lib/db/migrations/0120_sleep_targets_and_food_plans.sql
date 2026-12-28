-- 0120: sleep gets a set bedtime and wake time ("nights on target"), and nutrition
-- becomes a food plan instead of a weekly survey. All private to its owner.

-- `asleep` stays the time someone fell asleep: bed + minutes to fall asleep.
ALTER TABLE public.health_logs ADD COLUMN IF NOT EXISTS bed text CHECK (bed ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$');
ALTER TABLE public.health_logs ADD COLUMN IF NOT EXISTS fall_asleep_min smallint CHECK (fall_asleep_min BETWEEN 0 AND 240);

CREATE TABLE IF NOT EXISTS public.sleep_targets (
  user_id uuid PRIMARY KEY DEFAULT auth.uid() REFERENCES public.profiles(id) ON DELETE CASCADE,
  bed     text NOT NULL CHECK (bed ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
  wake    text NOT NULL CHECK (wake ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' AND wake <> bed)
);
ALTER TABLE public.sleep_targets ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS sleep_targets_own ON public.sleep_targets;
CREATE POLICY sleep_targets_own ON public.sleep_targets FOR ALL TO authenticated
  USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());

-- One row per day a plan was saved; the newest is the current one.
-- Shape: NutritionPlan in lib/domain/nutrition.ts.
CREATE TABLE IF NOT EXISTS public.nutrition_plans (
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES public.profiles(id) ON DELETE CASCADE,
  day     date NOT NULL,
  plan    jsonb NOT NULL CHECK (jsonb_typeof(plan) = 'object' AND pg_column_size(plan) < 60000),
  PRIMARY KEY (user_id, day)
);
ALTER TABLE public.nutrition_plans ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS nutrition_plans_own ON public.nutrition_plans;
CREATE POLICY nutrition_plans_own ON public.nutrition_plans FOR ALL TO authenticated
  USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());

-- health_changes now links any number of ongoing calendar activities (one per
-- kind), not one two-week trial.
ALTER TABLE public.health_changes ALTER COLUMN end_day DROP NOT NULL;
DROP INDEX IF EXISTS public.health_changes_one_open;
CREATE UNIQUE INDEX IF NOT EXISTS health_changes_open_kind
  ON public.health_changes (user_id, area, kind) WHERE NOT closed;

NOTIFY pgrst, 'reload schema';
