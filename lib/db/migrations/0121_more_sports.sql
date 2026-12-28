-- 0121: levels for cycling, pool swimming, cross-country skiing and climbing.
-- Rules: docs/LEVELS.md; code: lib/domain/levels.ts + sports.ts. Climbs are logged
-- by grade, not distance. Skill keys live here too, so a new one needs a migration.

ALTER TABLE public.level_results
  ADD COLUMN IF NOT EXISTS grade text CHECK (grade ~ '^5\.([4-9]|1[0-5][a-d])$'),
  ALTER COLUMN distance_m DROP NOT NULL;
ALTER TABLE public.level_results DROP CONSTRAINT IF EXISTS level_results_kind_check;
ALTER TABLE public.level_results ADD CONSTRAINT level_results_kind_check
  CHECK (kind IN ('run', 'hike', 'bike', 'swim', 'ski', 'climb'));
ALTER TABLE public.level_results DROP CONSTRAINT IF EXISTS level_results_measured;
ALTER TABLE public.level_results ADD CONSTRAINT level_results_measured
  CHECK ((kind = 'climb') = (grade IS NOT NULL) AND (kind = 'climb') = (distance_m IS NULL));

ALTER TABLE public.level_nudge_seen DROP CONSTRAINT IF EXISTS level_nudge_seen_skill_check;
ALTER TABLE public.level_nudge_seen ADD CONSTRAINT level_nudge_seen_skill_check
  CHECK (skill IN ('hiking', 'sprint', 'middle', 'distance', 'ultra', 'cycling', 'swimming', 'skiing', 'climbing'));
ALTER TABLE public.invitations DROP CONSTRAINT IF EXISTS invitations_min_level_skill_check;
ALTER TABLE public.invitations ADD CONSTRAINT invitations_min_level_skill_check
  CHECK (min_level_skill IN ('hiking', 'sprint', 'middle', 'distance', 'ultra', 'cycling', 'swimming', 'skiing', 'climbing'));

ALTER TABLE public.coach_profiles DROP CONSTRAINT IF EXISTS coach_profiles_specialties_known;
ALTER TABLE public.coach_profiles ADD CONSTRAINT coach_profiles_specialties_known
  CHECK (cardinality(specialties) <= 10 AND array_position(specialties, NULL) IS NULL
         AND specialties <@ ARRAY['running','hiking','cycling','swimming','skiing','climbing',
                                  'strength','mobility','sleep','nutrition']);

-- As in 0108, with the new kinds. Swim and ski adventures don't count: those are
-- open water and mountains, not a timed pool or course.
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
      'id', d.id, 'kind', v.category, 'date', d.completed_on,
      'distanceM', v.distance_km * 1000, 'timeSec', d.time_sec,
      'climbM', v.elevation_gain_m, 'packKg', NULL,
      'source', 'adventure', 'estimated', false, 'label', v.name, 'adventureId', d.adventure_id)
    FROM public.adventure_completions d
    JOIN public.adventures v ON v.id = d.adventure_id
    WHERE d.user_id = auth.uid()
      AND v.category IN ('hike', 'run', 'bike')
      AND v.distance_km > 0
      -- A trip of several days isn't one day's result unless its time says so.
      AND (d.time_sec IS NOT NULL OR coalesce(v.est_duration_minutes, 0) <= 1440)
  ) r;
$$;

-- As in 0110, with the new kinds.
CREATE OR REPLACE FUNCTION push_private.level_last_on(p_user uuid)
RETURNS TABLE (skill text, last_on date)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  WITH r AS (
    SELECT l.kind, l.occurred_on AS d, l.distance_m AS m, l.time_sec IS NOT NULL AS timed
    FROM level_results l WHERE l.user_id = p_user
    UNION ALL
    SELECT x.ex->>'type',
           coalesce((SELECT min(ai.scheduled_for) FROM completion_instances ci
                     JOIN activity_instances ai ON ai.id = ci.instance_id
                     WHERE ci.completion_id = c.id), c.occurred_at::date),
           (s.st->>'distanceM')::double precision,
           jsonb_typeof(s.st->'timeSec') = 'number'
    FROM completions c
    CROSS JOIN LATERAL jsonb_array_elements(
      CASE WHEN jsonb_typeof(c.entry#>'{plan,exercises}') = 'array'
           THEN c.entry#>'{plan,exercises}' ELSE '[]'::jsonb END) AS x(ex)
    CROSS JOIN LATERAL jsonb_array_elements(
      CASE WHEN jsonb_typeof(c.entry->'sets') = 'array'
           THEN c.entry->'sets' ELSE '[]'::jsonb END) AS s(st)
    WHERE c.user_id = p_user AND c.deleted_at IS NULL AND c.entry->>'kind' = 'workout'
      AND x.ex->>'type' IN ('run', 'hike', 'bike', 'swim', 'ski') AND s.st->>'exerciseId' = x.ex->>'id'
      AND s.st->>'done' = 'true' AND jsonb_typeof(s.st->'distanceM') = 'number'
    UNION ALL
    SELECT v.category, d.completed_on, v.distance_km * 1000, d.time_sec IS NOT NULL
    FROM adventure_completions d JOIN adventures v ON v.id = d.adventure_id
    WHERE d.user_id = p_user AND v.category IN ('hike', 'run', 'bike') AND v.distance_km > 0
      AND (d.time_sec IS NOT NULL OR coalesce(v.est_duration_minutes, 0) <= 1440)
  )
  SELECT 'hiking', max(d) FROM r WHERE kind IN ('run', 'hike') AND m > 0 HAVING max(d) IS NOT NULL
  UNION ALL
  SELECT 'cycling', max(d) FROM r WHERE kind = 'bike' AND m > 0 HAVING max(d) IS NOT NULL
  UNION ALL
  SELECT 'swimming', max(d) FROM r WHERE kind = 'swim' AND timed AND m >= 90 HAVING max(d) IS NOT NULL
  UNION ALL
  SELECT 'skiing', max(d) FROM r WHERE kind = 'ski' AND timed AND m >= 5000 HAVING max(d) IS NOT NULL
  UNION ALL
  SELECT 'climbing', max(d) FROM r WHERE kind = 'climb' HAVING max(d) IS NOT NULL
  UNION ALL
  SELECT k, max(d) FROM (
    SELECT d, CASE WHEN m <= 210 THEN 'sprint' WHEN m <= 1700 THEN 'middle'
                   WHEN m <= 43000 THEN 'distance' ELSE 'ultra' END AS k
    FROM r WHERE kind = 'run' AND timed AND m >= 60) runs
  GROUP BY k;
$$;

CREATE OR REPLACE FUNCTION push_private.due_levels(p_now timestamptz)
RETURNS TABLE (user_id uuid, body text, dedupe text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, push_private AS $$
  SELECT p.id,
         'No new result in ' || p.level_nudge_days || ' days: ' || string_agg(
           CASE l.skill WHEN 'hiking' THEN 'Hiking' WHEN 'sprint' THEN 'Sprint running'
             WHEN 'middle' THEN 'Middle-distance running' WHEN 'distance' THEN 'Distance running'
             WHEN 'ultra' THEN 'Ultra running' WHEN 'cycling' THEN 'Cycling'
             WHEN 'swimming' THEN 'Swimming' WHEN 'skiing' THEN 'Cross-country skiing'
             ELSE 'Climbing' END, ', ' ORDER BY l.skill) || '.',
         'lvl:' || p.id || ':' || t.t::date
  FROM public.profiles p
  CROSS JOIN LATERAL (SELECT p_now AT TIME ZONE push_private.safe_tz(p.timezone) AS t) t
  CROSS JOIN LATERAL push_private.level_last_on(p.id) l
  WHERE p.level_nudge_days IS NOT NULL
    AND t.t::time >= '09:00' AND t.t::time < '09:15'
    AND EXISTS (SELECT 1 FROM public.push_subscriptions s WHERE s.user_id = p.id)
    AND t.t::date - l.last_on = p.level_nudge_days
  GROUP BY p.id, p.level_nudge_days, t.t;
$$;

REVOKE ALL ON ALL FUNCTIONS IN SCHEMA push_private FROM public, anon, authenticated;

NOTIFY pgrst, 'reload schema';
