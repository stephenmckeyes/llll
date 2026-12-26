-- 0106 — results that prove running and hiking levels (docs/LEVELS.md).
--
-- Levels are never stored: they are worked out from results on read
-- (lib/domain/levels.ts). Results come from three places:
--   * runs / hikes logged in a workout (completions.entry),
--   * hike / run adventures marked done (now with an optional time),
--   * level_results: ones entered on /levels, e.g. an old best or the
--     starting question (estimated = true).

CREATE TABLE IF NOT EXISTS public.level_results (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     uuid NOT NULL DEFAULT auth.uid() REFERENCES public.profiles(id) ON DELETE CASCADE,
  kind        text NOT NULL CHECK (kind IN ('run', 'hike')),
  occurred_on date NOT NULL,
  distance_m  double precision NOT NULL CHECK (distance_m > 0 AND distance_m <= 1000000),
  time_sec    integer CHECK (time_sec > 0 AND time_sec <= 2592000),
  climb_m     double precision CHECK (climb_m >= 0 AND climb_m <= 20000),
  pack_kg     double precision CHECK (pack_kg >= 0 AND pack_kg <= 150),
  estimated   boolean NOT NULL DEFAULT false,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS level_results_user_idx ON public.level_results (user_id, occurred_on);

ALTER TABLE public.level_results ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS level_results_own ON public.level_results;
CREATE POLICY level_results_own ON public.level_results FOR ALL
  USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());

ALTER TABLE public.adventure_completions
  ADD COLUMN IF NOT EXISTS time_sec integer CHECK (time_sec > 0 AND time_sec <= 2592000);

-- Every result of the caller, as one jsonb array (no row limit to hit).
-- SECURITY INVOKER: row security applies, and each part filters to the caller.
CREATE OR REPLACE FUNCTION public.get_my_level_results()
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = public
AS $$
  SELECT coalesce(jsonb_agg(r.obj), '[]'::jsonb) FROM (
    SELECT jsonb_build_object(
      'id', l.id, 'kind', l.kind, 'date', l.occurred_on, 'distanceM', l.distance_m,
      'timeSec', l.time_sec, 'climbM', l.climb_m, 'packKg', l.pack_kg,
      'source', 'manual', 'estimated', l.estimated, 'label', NULL, 'adventureId', NULL) AS obj
    FROM public.level_results l
    WHERE l.user_id = auth.uid()

    UNION ALL
    SELECT jsonb_build_object(
      'id', c.id || ':' || (x.ex->>'id') || ':' || coalesce(s.st->>'set', ''),
      'kind', x.ex->>'type',
      'date', coalesce(i.scheduled_for, c.occurred_at::date),
      'distanceM', s.st->'distanceM', 'timeSec', s.st->'timeSec',
      'climbM', s.st->'climbM', 'packKg', s.st->'packKg',
      'source', 'workout', 'estimated', false, 'label', i.name, 'adventureId', i.adventure_id)
    FROM public.completions c
    LEFT JOIN LATERAL (
      SELECT ai.scheduled_for, a.name, a.adventure_id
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
      AND x.ex->>'type' IN ('run', 'hike')
      AND s.st->>'exerciseId' = x.ex->>'id'
      AND s.st->>'done' = 'true'
      AND jsonb_typeof(s.st->'distanceM') = 'number'

    UNION ALL
    SELECT jsonb_build_object(
      'id', d.adventure_id, 'kind', v.category, 'date', d.completed_on,
      'distanceM', v.distance_km * 1000, 'timeSec', d.time_sec,
      'climbM', v.elevation_gain_m, 'packKg', NULL,
      'source', 'adventure', 'estimated', false, 'label', v.name, 'adventureId', d.adventure_id)
    FROM public.adventure_completions d
    JOIN public.adventures v ON v.id = d.adventure_id
    WHERE d.user_id = auth.uid()
      AND v.category IN ('hike', 'run')
      AND v.distance_km > 0
      -- A trip of several days isn't one day's result unless its time says so.
      AND (d.time_sec IS NOT NULL OR coalesce(v.est_duration_minutes, 0) <= 1440)
  ) r;
$$;
REVOKE ALL ON FUNCTION public.get_my_level_results() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_my_level_results() TO authenticated;

NOTIFY pgrst, 'reload schema';
