-- 0122: skydiving (license, jumps, freefall time) with drop zones as adventures, and
-- a grade on climbs so they can be compared with your level. Rules: docs/LEVELS.md;
-- code: lib/domain/skydiving.ts + levels.ts.

ALTER TABLE public.adventures DROP CONSTRAINT IF EXISTS adventures_category_check;
ALTER TABLE public.adventures ADD CONSTRAINT adventures_category_check CHECK (category IN (
  'hike', 'climb', 'run', 'bike', 'paddle', 'swim', 'ski', 'skydive', 'camp', 'wildlife', 'scenic', 'other'));
ALTER TABLE public.adventures
  ADD COLUMN IF NOT EXISTS climb_grade text
    CHECK (climb_grade IS NULL OR (category = 'climb' AND climb_grade ~ '^5\.([4-9]|1[0-5][a-d])$'));

-- What a day at a drop zone adds up to. Null = not said.
ALTER TABLE public.adventure_completions
  ADD COLUMN IF NOT EXISTS jumps integer CHECK (jumps BETWEEN 1 AND 100),
  ADD COLUMN IF NOT EXISTS freefall_sec integer CHECK (freefall_sec BETWEEN 1 AND 36000);

-- Jumps entered on /levels/skydiving: one day, or everything so far in one line.
CREATE TABLE IF NOT EXISTS public.skydive_log (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id      uuid NOT NULL DEFAULT auth.uid() REFERENCES public.profiles(id) ON DELETE CASCADE,
  occurred_on  date NOT NULL,
  jumps        integer NOT NULL DEFAULT 0 CHECK (jumps BETWEEN 0 AND 50000),
  freefall_sec integer NOT NULL DEFAULT 0 CHECK (freefall_sec BETWEEN 0 AND 3600000),
  license      text CHECK (license IN ('A', 'B', 'C', 'D')),
  created_at   timestamptz NOT NULL DEFAULT now(),
  CHECK (jumps > 0 OR (license IS NOT NULL AND freefall_sec = 0))
);
CREATE INDEX IF NOT EXISTS skydive_log_user_idx ON public.skydive_log (user_id, occurred_on);
ALTER TABLE public.skydive_log ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS skydive_log_own ON public.skydive_log;
CREATE POLICY skydive_log_own ON public.skydive_log FOR ALL
  USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());
REVOKE ALL ON public.skydive_log FROM anon;
GRANT SELECT, INSERT, DELETE ON public.skydive_log TO authenticated;

-- Everything the caller has jumped, as one jsonb array (no row limit to hit). A drop
-- zone marked done without a number is one jump.
CREATE OR REPLACE FUNCTION public.get_my_skydives()
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = public
AS $$
  SELECT coalesce(jsonb_agg(r.obj ORDER BY r.d DESC, r.t DESC), '[]'::jsonb) FROM (
    SELECT l.occurred_on AS d, l.created_at AS t, jsonb_build_object(
      'id', l.id, 'date', l.occurred_on, 'jumps', l.jumps, 'freefallSec', l.freefall_sec,
      'license', l.license, 'place', NULL, 'adventureId', NULL) AS obj
    FROM public.skydive_log l
    WHERE l.user_id = auth.uid()
    UNION ALL
    SELECT c.completed_on, c.created_at, jsonb_build_object(
      'id', c.id, 'date', c.completed_on, 'jumps', coalesce(c.jumps, 1), 'freefallSec', coalesce(c.freefall_sec, 0),
      'license', NULL, 'place', v.name, 'adventureId', v.id)
    FROM public.adventure_completions c
    JOIN public.adventures v ON v.id = c.adventure_id
    WHERE c.user_id = auth.uid() AND v.category = 'skydive'
  ) r;
$$;
REVOKE ALL ON FUNCTION public.get_my_skydives() FROM public, anon;
GRANT EXECUTE ON FUNCTION public.get_my_skydives() TO authenticated;

-- As in 0108, but an outing with jumps on it is kept too.
CREATE OR REPLACE FUNCTION public.record_adventure_completion()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_adv uuid;
  v_owner uuid;
  v_single boolean;
  v_day date;
BEGIN
  IF NEW.status = OLD.status THEN
    RETURN NEW;
  END IF;
  SELECT a.adventure_id, a.user_id, a.rhythm->>'type' = 'single'
    INTO v_adv, v_owner, v_single
  FROM public.activities a WHERE a.id = NEW.activity_id;
  IF v_adv IS NULL THEN
    RETURN NEW;
  END IF;

  -- Undone on the calendar: take the outing back unless something was added to it.
  IF OLD.status = 'completed' THEN
    DELETE FROM public.adventure_completions
    WHERE user_id = v_owner AND adventure_id = v_adv
      AND completed_on = OLD.scheduled_for AND source = 'calendar'
      AND rating IS NULL AND review IS NULL AND time_sec IS NULL
      AND jumps IS NULL AND freefall_sec IS NULL;
  END IF;
  IF NEW.status NOT IN ('completed', 'missed') THEN
    RETURN NEW;
  END IF;

  IF v_single THEN
    -- Every day resolved, and at least one actually done.
    IF EXISTS (
      SELECT 1 FROM public.activity_instances
      WHERE activity_id = NEW.activity_id AND status = 'pending'
    ) THEN
      RETURN NEW;
    END IF;
    SELECT max(scheduled_for) INTO v_day FROM public.activity_instances
    WHERE activity_id = NEW.activity_id AND status = 'completed';
  ELSIF NEW.status = 'completed' THEN
    v_day := NEW.scheduled_for;
  END IF;
  IF v_day IS NULL THEN
    RETURN NEW;
  END IF;

  INSERT INTO public.adventure_completions (user_id, adventure_id, completed_on, source)
  SELECT v_owner, v_adv, v_day, 'calendar'
  WHERE NOT EXISTS (
    SELECT 1 FROM public.adventure_completions
    WHERE user_id = v_owner AND adventure_id = v_adv AND completed_on = v_day
  );
  RETURN NEW;
END;
$$;

-- As in 0121, plus swims and skis done as adventures. The app never turns those into
-- a level; they only show how far you've gone.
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
      AND v.category IN ('hike', 'run', 'bike', 'swim', 'ski')
      AND v.distance_km > 0
      -- A trip of several days isn't one day's result unless its time says so.
      AND (d.time_sec IS NOT NULL OR coalesce(v.est_duration_minutes, 0) <= 1440)
  ) r;
$$;

NOTIFY pgrst, 'reload schema';
