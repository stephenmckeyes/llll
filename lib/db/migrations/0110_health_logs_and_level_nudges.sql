-- 0110: the first Levels page gets Sleep and Nutrition beside Fitness, and a
-- level that hasn't had a new result for a while sends one notice.

-- ---- Sleep and nutrition: one private row per day --------------------------------
-- A night belongs to the day you wake up.
CREATE TABLE IF NOT EXISTS public.health_logs (
  user_id  uuid NOT NULL DEFAULT auth.uid() REFERENCES public.profiles(id) ON DELETE CASCADE,
  day      date NOT NULL,
  asleep   text CHECK (asleep ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
  awake    text CHECK (awake ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
  servings smallint CHECK (servings BETWEEN 0 AND 30),
  PRIMARY KEY (user_id, day),
  CONSTRAINT health_logs_night CHECK (
    (asleep IS NULL) = (awake IS NULL) AND (asleep IS NULL OR asleep <> awake))
);
ALTER TABLE public.health_logs ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS health_logs_own ON public.health_logs;
CREATE POLICY health_logs_own ON public.health_logs FOR ALL
  USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());

-- ---- Level reminders --------------------------------------------------------------
-- Days without a new result before the notice; NULL = never.
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS level_nudge_days smallint DEFAULT 60;
ALTER TABLE public.profiles DROP CONSTRAINT IF EXISTS profiles_level_nudge_days_valid;
ALTER TABLE public.profiles ADD CONSTRAINT profiles_level_nudge_days_valid
  CHECK (level_nudge_days IN (30, 60, 90, 180));

-- Dismissed until there's a newer result to go stale.
CREATE TABLE IF NOT EXISTS public.level_nudge_seen (
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES public.profiles(id) ON DELETE CASCADE,
  skill   text NOT NULL CHECK (skill IN ('hiking', 'sprint', 'middle', 'distance', 'ultra')),
  last_on date NOT NULL,
  PRIMARY KEY (user_id, skill)
);
ALTER TABLE public.level_nudge_seen ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS level_nudge_seen_own ON public.level_nudge_seen;
CREATE POLICY level_nudge_seen_own ON public.level_nudge_seen FOR ALL
  USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());

-- The newest result behind each of a person's levels. Same three sources as
-- get_my_level_results; distances split as in runSkill (lib/domain/levels.ts).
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
      AND x.ex->>'type' IN ('run', 'hike') AND s.st->>'exerciseId' = x.ex->>'id'
      AND s.st->>'done' = 'true' AND jsonb_typeof(s.st->'distanceM') = 'number'
    UNION ALL
    SELECT v.category, d.completed_on, v.distance_km * 1000, d.time_sec IS NOT NULL
    FROM adventure_completions d JOIN adventures v ON v.id = d.adventure_id
    WHERE d.user_id = p_user AND v.category IN ('hike', 'run') AND v.distance_km > 0
      AND (d.time_sec IS NOT NULL OR coalesce(v.est_duration_minutes, 0) <= 1440)
  )
  SELECT 'hiking', max(d) FROM r WHERE m > 0 HAVING max(d) IS NOT NULL
  UNION ALL
  SELECT k, max(d) FROM (
    SELECT d, CASE WHEN m <= 210 THEN 'sprint' WHEN m <= 1700 THEN 'middle'
                   WHEN m <= 43000 THEN 'distance' ELSE 'ultra' END AS k
    FROM r WHERE kind = 'run' AND timed AND m >= 60) runs
  GROUP BY k;
$$;

CREATE OR REPLACE FUNCTION public.get_my_stale_levels()
RETURNS TABLE (skill text, last_on date)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, push_private AS $$
  SELECT l.skill, l.last_on
  FROM public.profiles p
  CROSS JOIN LATERAL push_private.level_last_on(p.id) l
  LEFT JOIN public.level_nudge_seen s ON s.user_id = p.id AND s.skill = l.skill
  WHERE p.id = auth.uid()
    AND (now() AT TIME ZONE push_private.safe_tz(p.timezone))::date - l.last_on >= p.level_nudge_days
    AND (s.last_on IS NULL OR s.last_on < l.last_on)
  ORDER BY l.last_on;
$$;
REVOKE ALL ON FUNCTION public.get_my_stale_levels() FROM public, anon;
GRANT EXECUTE ON FUNCTION public.get_my_stale_levels() TO authenticated;

-- One push at 9:00 on the day a level goes stale. Only that day, so turning this
-- on never sends a pile about old results.
CREATE OR REPLACE FUNCTION push_private.due_levels(p_now timestamptz)
RETURNS TABLE (user_id uuid, body text, dedupe text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, push_private AS $$
  SELECT p.id,
         'No new result in ' || p.level_nudge_days || ' days: ' || string_agg(
           CASE l.skill WHEN 'hiking' THEN 'Hiking' WHEN 'sprint' THEN 'Sprint running'
             WHEN 'middle' THEN 'Middle-distance running' WHEN 'distance' THEN 'Distance running'
             ELSE 'Ultra running' END, ', ' ORDER BY l.skill) || '.',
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

-- As in 0105, plus due_levels.
CREATE OR REPLACE FUNCTION push_private.tick() RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, push_private AS $$
DECLARE c push_private.config;
BEGIN
  SELECT * INTO c FROM push_private.config;
  IF NOT FOUND THEN RETURN; END IF;

  PERFORM push_private.enqueue(d.user_id, 'reminders', d.title, d.body, d.url, d.dedupe, d.data)
  FROM push_private.due_today(now()) d;
  PERFORM push_private.enqueue(d.user_id, 'reminders', d.title, d.body, d.url, d.dedupe, d.data)
  FROM push_private.due_reminders(now()) d;
  PERFORM push_private.enqueue(r.user_id, 'reviews', 'Review ready', r.body, '/reviews', r.dedupe)
  FROM push_private.due_reviews(now()) r;
  PERFORM push_private.enqueue(l.user_id, 'levels', 'Time to update a level', l.body, '/levels', l.dedupe)
  FROM push_private.due_levels(now()) l;

  IF EXISTS (
    SELECT 1 FROM push_private.queue
    WHERE sent_at IS NULL AND attempts < 3
      AND created_at > now() - interval '1 hour'
      AND (claimed_at IS NULL OR claimed_at < now() - interval '3 minutes')
  ) THEN
    PERFORM net.http_post(
      url := c.site_url || '/api/push',
      headers := jsonb_build_object('content-type', 'application/json',
                                    'authorization', 'Bearer ' || c.secret),
      body := '{}'::jsonb,
      timeout_milliseconds := 20000);
  END IF;
END $$;

REVOKE ALL ON ALL FUNCTIONS IN SCHEMA push_private FROM public, anon, authenticated;

NOTIFY pgrst, 'reload schema';
