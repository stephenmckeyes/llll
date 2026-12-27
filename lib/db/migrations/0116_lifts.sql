-- 0116: lifts behind strength levels. Rules: lib/domain/strength.ts, docs/LEVELS.md.
-- Levels are worked out on read, never stored.

-- Lifts entered on /levels. weight_kg is what was typed: the bar, one dumbbell of a
-- pair, or what was added to body weight (null = nothing added).
CREATE TABLE IF NOT EXISTS public.lift_results (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     uuid NOT NULL DEFAULT auth.uid() REFERENCES public.profiles(id) ON DELETE CASCADE,
  occurred_on date NOT NULL,
  lift        text NOT NULL CHECK (lift ~ '^[a-z0-9-]{2,40}$'),
  reps        smallint NOT NULL CHECK (reps BETWEEN 1 AND 500),
  weight_kg   numeric(6, 2) CHECK (weight_kg BETWEEN 0 AND 600),
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS lift_results_user_idx ON public.lift_results (user_id, occurred_on DESC);
ALTER TABLE public.lift_results ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS lift_results_own ON public.lift_results;
CREATE POLICY lift_results_own ON public.lift_results FOR ALL
  USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());

-- Body weight, for moves that lift it (push-ups, pull-ups). Private; dated because it changes.
CREATE TABLE IF NOT EXISTS public.body_weights (
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES public.profiles(id) ON DELETE CASCADE,
  day     date NOT NULL,
  kg      numeric(5, 2) NOT NULL CHECK (kg BETWEEN 25 AND 350),
  PRIMARY KEY (user_id, day)
);
ALTER TABLE public.body_weights ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS body_weights_own ON public.body_weights;
CREATE POLICY body_weights_own ON public.body_weights FOR ALL
  USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());

REVOKE ALL ON public.lift_results, public.body_weights FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.lift_results, public.body_weights TO authenticated;

-- Everything the caller has lifted. From each workout: per exercise, the heaviest and the
-- longest set of up to 10 reps, and the same above 10 (those count for muscular endurance).
CREATE OR REPLACE FUNCTION public.get_my_lifts()
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = public
AS $$
  WITH sets AS (
    SELECT c.id AS completion_id, x.ex->>'name' AS name, i.name AS label,
      coalesce(i.scheduled_for, c.occurred_at::date) AS on_day,
      (s.st->>'value')::int AS reps,
      CASE WHEN jsonb_typeof(s.st->'weight') = 'number' THEN
        (s.st->>'weight')::numeric * CASE WHEN c.entry#>>'{plan,unit}' = 'lb' THEN 0.45359237 ELSE 1 END
      END AS kg
    FROM public.completions c
    LEFT JOIN LATERAL (
      SELECT ai.scheduled_for, a.name
      FROM public.completion_instances ci
      JOIN public.activity_instances ai ON ai.id = ci.instance_id
      JOIN public.activities a ON a.id = ai.activity_id
      WHERE ci.completion_id = c.id
      ORDER BY ai.scheduled_for LIMIT 1
    ) i ON true
    CROSS JOIN LATERAL jsonb_array_elements(
      CASE WHEN jsonb_typeof(c.entry#>'{plan,exercises}') = 'array'
           THEN c.entry#>'{plan,exercises}' ELSE '[]'::jsonb END) AS x(ex)
    CROSS JOIN LATERAL jsonb_array_elements(
      CASE WHEN jsonb_typeof(c.entry->'sets') = 'array'
           THEN c.entry->'sets' ELSE '[]'::jsonb END) AS s(st)
    WHERE c.user_id = auth.uid()
      AND c.deleted_at IS NULL
      AND c.entry->>'kind' = 'workout'
      AND x.ex->>'type' IS NULL
      AND x.ex->>'measure' = 'reps'
      AND s.st->>'exerciseId' = x.ex->>'id'
      AND s.st->>'done' = 'true'
      AND jsonb_typeof(s.st->'value') = 'number'
      AND (s.st->>'value')::numeric BETWEEN 1 AND 500
  ), ranked AS (
    SELECT *,
      row_number() OVER (PARTITION BY completion_id, lower(name), reps <= 10
        ORDER BY coalesce(kg, 0) * (1 + reps / 30.0) DESC, reps DESC) AS by_weight,
      row_number() OVER (PARTITION BY completion_id, lower(name), reps <= 10
        ORDER BY reps DESC, coalesce(kg, 0) DESC) AS by_reps
    FROM sets
  )
  SELECT coalesce(jsonb_agg(r.obj), '[]'::jsonb) FROM (
    SELECT jsonb_build_object('id', l.id, 'date', l.occurred_on, 'lift', l.lift, 'reps', l.reps,
      'kg', l.weight_kg, 'source', 'manual', 'label', NULL) AS obj
    FROM public.lift_results l
    WHERE l.user_id = auth.uid()
    UNION ALL
    SELECT jsonb_build_object('id', completion_id || ':' || lower(name) || ':' || reps || ':' || coalesce(round(kg, 2), 0),
      'date', on_day, 'lift', name, 'reps', reps, 'kg', round(kg, 2), 'source', 'workout', 'label', label)
    FROM ranked
    WHERE by_weight = 1 OR by_reps = 1
  ) r;
$$;
REVOKE ALL ON FUNCTION public.get_my_lifts() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_my_lifts() TO authenticated;

NOTIFY pgrst, 'reload schema';
