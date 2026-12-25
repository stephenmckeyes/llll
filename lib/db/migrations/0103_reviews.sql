-- ===========================================================================
-- 0103_reviews.sql — periodic reviews (week / month / quarter / half / year).
--
-- Nothing about a review is stored: get_review_data returns the raw rows for a
-- period AND the one before it, and lib/domain/reviews.ts turns them into
-- slides on read (so fixing a past day fixes its review).
--   - profiles.review_cadences: which reviews you want.
--   - review_seen: which ones you've opened / dismissed (for the notice).
--   - push: 9 AM (your time) the morning after a period closes.
-- ===========================================================================

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS review_cadences text[] NOT NULL DEFAULT '{week,month}';
ALTER TABLE public.profiles DROP CONSTRAINT IF EXISTS profiles_review_cadences_valid;
ALTER TABLE public.profiles ADD CONSTRAINT profiles_review_cadences_valid
  CHECK (review_cadences <@ ARRAY['week','month','quarter','half','year']);

CREATE TABLE IF NOT EXISTS public.review_seen (
  user_id      uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  cadence      text NOT NULL CHECK (cadence IN ('week','month','quarter','half','year')),
  period_start date NOT NULL,
  seen_at      timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, cadence, period_start)
);
ALTER TABLE public.review_seen ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS review_seen_self ON public.review_seen;
CREATE POLICY review_seen_self ON public.review_seen
  FOR ALL USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());

-- p_prev_from … p_from-1 is the period before; p_from … p_to is this one.
CREATE OR REPLACE FUNCTION public.get_review_data(p_prev_from date, p_from date, p_to date)
RETURNS jsonb
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = public AS $$
  WITH inst AS (
    SELECT i.id, i.activity_id, i.scheduled_for, i.status::text AS status,
           CASE WHEN cardinality(i.tags) > 0 THEN i.tags ELSE a.default_skill_tags END AS tags
    FROM public.activities a
    JOIN public.activity_instances i ON i.activity_id = a.id
    WHERE a.user_id = auth.uid()
      AND i.scheduled_for BETWEEN greatest(p_prev_from, p_to - 800) AND p_to
  )
  SELECT jsonb_build_object(
    'activities', coalesce((
      SELECT jsonb_agg(jsonb_build_object(
        'id', a.id, 'name', a.name, 'rhythm', a.rhythm, 'startDate', a.start_date,
        'mode', coalesce(a.completion_mode, 'mark'),
        'goalTarget', a.goal_target, 'goalPeriod', a.goal_period, 'goalMetric', a.goal_metric))
      FROM public.activities a WHERE a.id IN (SELECT activity_id FROM inst)), '[]'::jsonb),
    'rows', coalesce((
      SELECT jsonb_agg(jsonb_build_array(activity_id, scheduled_for, status, to_jsonb(tags))
                       ORDER BY scheduled_for)
      FROM inst), '[]'::jsonb),
    'entries', coalesce((
      SELECT jsonb_agg(jsonb_build_object('activityId', e.activity_id, 'date', e.scheduled_for, 'entry', e.entry))
      FROM (
        SELECT inst.activity_id, inst.scheduled_for, c.entry
        FROM inst
        JOIN public.completion_instances ci ON ci.instance_id = inst.id
        JOIN public.completions c ON c.id = ci.completion_id
        WHERE c.deleted_at IS NULL AND c.entry IS NOT NULL
        ORDER BY inst.scheduled_for DESC LIMIT 3000
      ) e), '[]'::jsonb),
    -- Completions per tag before this period and by its end → levels gained.
    'skills', coalesce((
      SELECT jsonb_agg(jsonb_build_object('tag', s.tag, 'before', s.before, 'after', s.after))
      FROM (
        SELECT t.tag,
               count(DISTINCT c.id) FILTER (WHERE i.scheduled_for < p_from) AS before,
               count(DISTINCT c.id) AS after
        FROM public.activities a
        JOIN public.activity_instances i ON i.activity_id = a.id
        JOIN public.completion_instances ci ON ci.instance_id = i.id
        JOIN public.completions c ON c.id = ci.completion_id AND c.deleted_at IS NULL
        CROSS JOIN LATERAL unnest(
          CASE WHEN cardinality(i.tags) > 0 THEN i.tags ELSE a.default_skill_tags END) AS t(tag)
        WHERE a.user_id = auth.uid() AND i.status <> 'missed' AND i.scheduled_for <= p_to
          AND NOT EXISTS (SELECT 1 FROM public.tags g
                          WHERE g.user_id = auth.uid() AND g.name = t.tag AND NOT g.counts_as_skill)
        GROUP BY t.tag
      ) s WHERE s.after > s.before), '[]'::jsonb),
    'adventures', coalesce((
      SELECT jsonb_agg(jsonb_build_object('name', v.name, 'date', d.completed_on) ORDER BY d.completed_on)
      FROM public.adventure_completions d JOIN public.adventures v ON v.id = d.adventure_id
      WHERE d.user_id = auth.uid() AND d.completed_on BETWEEN p_from AND p_to), '[]'::jsonb)
  );
$$;
REVOKE ALL ON FUNCTION public.get_review_data(date, date, date) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.get_review_data(date, date, date) TO authenticated;

-- ---- Push -------------------------------------------------------------------

CREATE OR REPLACE FUNCTION push_private.due_reviews(p_now timestamptz)
RETURNS TABLE (user_id uuid, body text, dedupe text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, push_private AS $$
  SELECT u.id,
         'Your ' || array_to_string(u.ready, ', ') || ' in numbers.',
         'rev:' || u.id || ':' || u.d
  FROM (
    SELECT p.id, l.t::date AS d, l.t,
           array_remove(ARRAY[
             CASE WHEN 'week' = ANY (p.review_cadences) AND extract(isodow FROM l.t) = 1 THEN 'week' END,
             CASE WHEN 'month' = ANY (p.review_cadences) AND extract(day FROM l.t) = 1 THEN 'month' END,
             CASE WHEN 'quarter' = ANY (p.review_cadences) AND extract(day FROM l.t) = 1
                   AND extract(month FROM l.t) IN (1, 4, 7, 10) THEN 'quarter' END,
             CASE WHEN 'half' = ANY (p.review_cadences) AND extract(day FROM l.t) = 1
                   AND extract(month FROM l.t) IN (1, 7) THEN 'half-year' END,
             CASE WHEN 'year' = ANY (p.review_cadences) AND extract(doy FROM l.t) = 1 THEN 'year' END
           ], NULL) AS ready
    FROM public.profiles p
    CROSS JOIN LATERAL (SELECT p_now AT TIME ZONE push_private.safe_tz(p.timezone) AS t) l
    WHERE EXISTS (SELECT 1 FROM public.push_subscriptions s WHERE s.user_id = p.id)
  ) u
  WHERE cardinality(u.ready) > 0
    AND u.t::time >= '09:00' AND u.t::time < '09:15'
    AND EXISTS (SELECT 1 FROM public.activities a JOIN public.activity_instances i ON i.activity_id = a.id
                WHERE a.user_id = u.id AND i.scheduled_for BETWEEN u.d - 7 AND u.d - 1);
$$;

CREATE OR REPLACE FUNCTION push_private.tick() RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, push_private AS $$
DECLARE c push_private.config;
BEGIN
  SELECT * INTO c FROM push_private.config;
  IF NOT FOUND THEN RETURN; END IF;

  PERFORM push_private.enqueue(d.user_id, 'reminders', d.title, d.body, d.url, d.dedupe)
  FROM push_private.due_reminders(now()) d;
  PERFORM push_private.enqueue(r.user_id, 'reviews', 'Review ready', r.body, '/reviews', r.dedupe)
  FROM push_private.due_reviews(now()) r;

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
