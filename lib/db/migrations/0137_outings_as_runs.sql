-- 0137 — a hiking trail you ran.
--
-- Most hiking trails are good runs too (lib/domain/good-run.ts), so an outing on one
-- can say it was a run. It then counts as a run in Levels: running pace no longer ends
-- up in how long your hikes take. Nothing already logged changes.

ALTER TABLE public.adventure_completions
  ADD COLUMN IF NOT EXISTS did_as text CHECK (did_as IN ('run'));

-- As in 0122, but a hike you ran is a run.
CREATE OR REPLACE FUNCTION public.get_my_level_results()
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = public
AS $$
  SELECT coalesce(jsonb_agg(r.obj), '[]'::jsonb) FROM (
    SELECT jsonb_build_object(
      'id', l.id, 'kind', l.kind, 'date', l.occurred_on, 'distanceM', coalesce(l.distance_m, 0), 'grade', l.grade,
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
      AND x.ex->>'type' IN ('run', 'hike', 'bike', 'swim', 'ski')
      AND s.st->>'exerciseId' = x.ex->>'id'
      AND s.st->>'done' = 'true'
      AND jsonb_typeof(s.st->'distanceM') = 'number'

    UNION ALL
    SELECT jsonb_build_object(
      'id', d.id, 'kind', CASE WHEN v.category = 'hike' THEN coalesce(d.did_as, 'hike') ELSE v.category END, 'date', d.completed_on,
      'distanceM', v.distance_km * 1000, 'timeSec', d.time_sec,
      'climbM', v.elevation_gain_m, 'packKg', NULL,
      'source', 'adventure', 'estimated', false, 'label', v.name, 'adventureId', d.adventure_id)
    FROM public.adventure_completions d
    JOIN public.adventures v ON v.id = d.adventure_id
    WHERE d.user_id = auth.uid()
      AND v.category IN ('hike', 'run', 'bike', 'swim', 'ski')
      AND v.distance_km > 0
      -- A trip of several days isn't one day's result unless its time says so.
      AND (d.time_sec IS NOT NULL OR coalesce(v.est_duration_minutes, 0) <= 1440)
  ) r;
$$;

NOTIFY pgrst, 'reload schema';
