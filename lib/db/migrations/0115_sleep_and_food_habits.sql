-- 0115: sleep gets "how rested", nutrition becomes a weekly check of food habits,
-- and either can put ONE change on the calendar for two weeks. All private.

ALTER TABLE public.health_logs ADD COLUMN IF NOT EXISTS rested smallint CHECK (rested BETWEEN 1 AND 5);
ALTER TABLE public.health_logs ADD COLUMN IF NOT EXISTS protein_g smallint CHECK (protein_g BETWEEN 0 AND 500);
-- NULL = protein isn't tracked.
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS protein_goal_g smallint CHECK (protein_goal_g BETWEEN 20 AND 400);

-- One check per week (its Monday). answers = { habit: 0 | 1 | 2 }, 2 = on target.
CREATE TABLE IF NOT EXISTS public.food_checks (
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES public.profiles(id) ON DELETE CASCADE,
  week    date NOT NULL CHECK (extract(isodow FROM week) = 1),
  answers jsonb NOT NULL CHECK (jsonb_typeof(answers) = 'object' AND pg_column_size(answers) < 2000),
  PRIMARY KEY (user_id, week)
);
ALTER TABLE public.food_checks ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS food_checks_own ON public.food_checks;
CREATE POLICY food_checks_own ON public.food_checks FOR ALL TO authenticated
  USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());

-- The one change being tried. It lives on the calendar as a normal activity.
CREATE TABLE IF NOT EXISTS public.health_changes (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     uuid NOT NULL DEFAULT auth.uid() REFERENCES public.profiles(id) ON DELETE CASCADE,
  area        text NOT NULL CHECK (area IN ('sleep', 'nutrition')),
  kind        text NOT NULL CHECK (length(kind) <= 40),
  start_day   date NOT NULL,
  end_day     date NOT NULL CHECK (end_day >= start_day),
  activity_id uuid REFERENCES public.activities(id) ON DELETE SET NULL,
  -- Stopped early, or its result was read.
  closed      boolean NOT NULL DEFAULT false,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS health_changes_one_open
  ON public.health_changes (user_id, area) WHERE NOT closed;
ALTER TABLE public.health_changes ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS health_changes_own ON public.health_changes;
CREATE POLICY health_changes_own ON public.health_changes FOR ALL TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid() AND (activity_id IS NULL OR EXISTS (
    SELECT 1 FROM public.activities a WHERE a.id = activity_id AND a.user_id = auth.uid())));

NOTIFY pgrst, 'reload schema';
