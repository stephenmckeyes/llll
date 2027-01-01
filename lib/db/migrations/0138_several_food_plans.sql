-- More than one food plan, and which one was followed when (user, Jan 1), so Nutrition can
-- show what switching did. Takes over from `nutrition_plans`, which kept one plan with a
-- copy for each day it was saved. That table is only read here and stays as it is.
-- Private, like everything under Levels.
CREATE TABLE IF NOT EXISTS public.food_plans (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id    uuid NOT NULL DEFAULT auth.uid() REFERENCES public.profiles(id) ON DELETE CASCADE,
  name       text NOT NULL CHECK (char_length(btrim(name)) BETWEEN 1 AND 40),
  plan       jsonb NOT NULL CHECK (jsonb_typeof(plan) = 'object' AND pg_column_size(plan) < 60000),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (id, user_id)
);
CREATE INDEX IF NOT EXISTS food_plans_user_idx ON public.food_plans (user_id, created_at);

-- From this day on, that plan, until the next row.
CREATE TABLE IF NOT EXISTS public.food_plan_starts (
  user_id uuid NOT NULL DEFAULT auth.uid(),
  day     date NOT NULL,
  plan_id uuid NOT NULL,
  PRIMARY KEY (user_id, day),
  -- Both columns, so nobody can start someone else's plan.
  FOREIGN KEY (plan_id, user_id) REFERENCES public.food_plans (id, user_id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS food_plan_starts_plan_idx ON public.food_plan_starts (plan_id, user_id);

ALTER TABLE public.food_plans ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.food_plan_starts ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS food_plans_own ON public.food_plans;
CREATE POLICY food_plans_own ON public.food_plans FOR ALL TO authenticated
  USING (user_id = (SELECT auth.uid())) WITH CHECK (user_id = (SELECT auth.uid()));
DROP POLICY IF EXISTS food_plan_starts_own ON public.food_plan_starts;
CREATE POLICY food_plan_starts_own ON public.food_plan_starts FOR ALL TO authenticated
  USING (user_id = (SELECT auth.uid())) WITH CHECK (user_id = (SELECT auth.uid()));
REVOKE ALL ON public.food_plans, public.food_plan_starts FROM anon, public;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.food_plans, public.food_plan_starts TO authenticated;

-- What people have now becomes "Plan 1", followed since the day they first saved it.
WITH copied AS (
  INSERT INTO public.food_plans (user_id, name, plan)
  SELECT DISTINCT ON (p.user_id) p.user_id, 'Plan 1', p.plan
  FROM public.nutrition_plans p
  WHERE NOT EXISTS (SELECT 1 FROM public.food_plans f WHERE f.user_id = p.user_id)
  ORDER BY p.user_id, p.day DESC
  RETURNING id, user_id
)
INSERT INTO public.food_plan_starts (user_id, day, plan_id)
SELECT c.user_id, (SELECT min(p.day) FROM public.nutrition_plans p WHERE p.user_id = c.user_id), c.id
FROM copied c
ON CONFLICT DO NOTHING;

NOTIFY pgrst, 'reload schema';
