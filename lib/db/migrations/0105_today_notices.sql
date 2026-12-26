-- ===========================================================================
-- 0105_today_notices.sql — today's activities as notifications that stay
-- until they're done.
--   push_prefs.today_at — when the day's activities arrive (your time, on the
--                 half hour). NULL = only the reminders set on an activity.
--   push_private.today_items — the one definition of "on for today": pending,
--                 not archived, not overdue leftovers; "N per week" until its
--                 period ends, but not again on a day it was already logged.
--   get_my_today — the same list for the signed-in user (Today screen, the
--                 Complete button on a notice, clearing finished notices).
--   queue.data  — what the service worker needs: which occurrence, which day,
--                 whether Complete can be offered.
-- Also: get_review_data no longer counts skills (XP levels are gone).
-- ===========================================================================

ALTER TABLE public.push_prefs ADD COLUMN IF NOT EXISTS today_at text DEFAULT '08:00';
ALTER TABLE public.push_prefs DROP CONSTRAINT IF EXISTS push_prefs_today_at_valid;
ALTER TABLE public.push_prefs ADD CONSTRAINT push_prefs_today_at_valid
  CHECK (today_at IS NULL OR today_at ~ '^([01][0-9]|2[0-3]):(00|30)$');

ALTER TABLE push_private.queue ADD COLUMN IF NOT EXISTS data jsonb;

CREATE OR REPLACE FUNCTION push_private.today_items(p_user uuid, p_today date, p_tz text)
RETURNS TABLE (instance_id uuid, name text, times text[], done int, target int,
               needs_entry boolean, can_complete boolean)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT i.id, coalesce(nullif(i.name, ''), a.name),
         coalesce(a.scheduled_times, '{}')::text[], l.n, g.target,
         a.entry_kind IS NOT NULL,
         a.entry_kind IS NULL AND coalesce(a.completion_mode, 'mark') <> 'auto'
  FROM public.activities a
  JOIN public.activity_instances i ON i.activity_id = a.id
  CROSS JOIN LATERAL (
    SELECT CASE WHEN a.rhythm->>'type' = 'frequency' THEN coalesce((a.rhythm->>'count')::int, 1)
                ELSE greatest(coalesce(array_length(a.scheduled_times, 1), 1), 1) END AS target,
           -- First day AFTER the occurrence (a frequency one spans its period).
           CASE WHEN a.rhythm->>'type' <> 'frequency' THEN i.scheduled_for + 1
                WHEN a.rhythm ? 'perCount' AND a.rhythm ? 'perUnit' THEN
                  (i.scheduled_for + CASE a.rhythm->>'perUnit'
                     WHEN 'days'   THEN make_interval(days   => (a.rhythm->>'perCount')::int)
                     WHEN 'months' THEN make_interval(months => (a.rhythm->>'perCount')::int)
                     ELSE make_interval(weeks => (a.rhythm->>'perCount')::int) END)::date
                WHEN a.rhythm->>'period' = 'day' THEN i.scheduled_for + 1
                WHEN a.rhythm->>'period' = 'month' THEN (i.scheduled_for + interval '1 month')::date
                ELSE i.scheduled_for + 7 END AS ends
  ) g
  CROSS JOIN LATERAL (
    SELECT count(*)::int AS n,
           count(*) FILTER (WHERE (c.occurred_at AT TIME ZONE p_tz)::date = p_today)::int AS today
    FROM public.completion_instances ci
    JOIN public.completions c ON c.id = ci.completion_id AND c.deleted_at IS NULL
    WHERE ci.instance_id = i.id
  ) l
  WHERE a.user_id = p_user AND a.archived_at IS NULL AND i.status = 'pending'
    AND i.scheduled_for <= p_today AND i.scheduled_for > p_today - 400
    AND g.ends > p_today
    AND (g.ends = i.scheduled_for + 1 OR l.today = 0)
  ORDER BY (a.scheduled_times)[1] NULLS LAST, 2;
$$;

CREATE OR REPLACE FUNCTION push_private.today_body(
  p_times text[], p_done int, p_target int, p_24h boolean
) RETURNS text LANGUAGE sql STABLE AS $$
  SELECT coalesce(nullif(concat_ws(' · ',
    (SELECT 'Today at ' || string_agg(
              CASE WHEN p_24h THEN left(x, 5) ELSE to_char(left(x, 5)::time, 'FMHH12:MI AM') END,
              ', ' ORDER BY x)
     FROM unnest(p_times) x WHERE x ~ '^([01][0-9]|2[0-3]):[0-5][0-9]'),
    CASE WHEN p_target > 1 THEN p_done || ' of ' || p_target || ' done' END), ''), 'Today');
$$;

CREATE OR REPLACE FUNCTION public.get_my_today() RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, push_private AS $$
  SELECT jsonb_build_object(
    'day', d.day,
    -- Notices belong on this phone right now: wanted, and the morning has come.
    'notify', coalesce(pp.reminders, true)
              AND CASE WHEN pp.user_id IS NULL THEN d.t >= '08:00'
                       ELSE coalesce(d.t >= pp.today_at::time, false) END,
    'items', coalesce((
      SELECT jsonb_agg(jsonb_build_object(
        'instance', t.instance_id, 'name', t.name,
        'body', push_private.today_body(t.times, t.done, t.target, p.time_format = '24h'),
        'done', t.done, 'target', t.target,
        'needsEntry', t.needs_entry, 'canComplete', t.can_complete))
      FROM push_private.today_items(p.id, d.day, d.tz) t), '[]'::jsonb))
  FROM public.profiles p
  LEFT JOIN public.push_prefs pp ON pp.user_id = p.id
  CROSS JOIN LATERAL (SELECT push_private.safe_tz(p.timezone) AS tz) z
  CROSS JOIN LATERAL (SELECT z.tz, (now() AT TIME ZONE z.tz)::date AS day,
                             (now() AT TIME ZONE z.tz)::time AS t) d
  WHERE p.id = auth.uid();
$$;
REVOKE ALL ON FUNCTION public.get_my_today() FROM public, anon;
GRANT EXECUTE ON FUNCTION public.get_my_today() TO authenticated;

-- ---- Queueing ---------------------------------------------------------------

DROP FUNCTION IF EXISTS push_private.enqueue(uuid, text, text, text, text, text);
CREATE OR REPLACE FUNCTION push_private.enqueue(
  p_user uuid, p_kind text, p_title text, p_body text, p_url text, p_dedupe text,
  p_data jsonb DEFAULT NULL
) RETURNS void
LANGUAGE sql SECURITY DEFINER SET search_path = public, push_private AS $$
  INSERT INTO push_private.queue (user_id, title, body, url, dedupe, data)
  SELECT p_user, left(p_title, 120), left(coalesce(p_body, ''), 200), p_url, p_dedupe, p_data
  WHERE EXISTS (SELECT 1 FROM public.push_subscriptions s WHERE s.user_id = p_user)
    AND coalesce((
      SELECT CASE p_kind WHEN 'reminders' THEN p.reminders WHEN 'messages' THEN p.messages
                         WHEN 'social' THEN p.social WHEN 'reviews' THEN p.reviews ELSE true END
      FROM public.push_prefs p WHERE p.user_id = p_user), true)
  ON CONFLICT (dedupe) DO NOTHING;
$$;

-- The morning: one notice per activity. Only the first makes a sound; past 20
-- the rest fold into one "+N more".
CREATE OR REPLACE FUNCTION push_private.due_today(p_now timestamptz)
RETURNS TABLE (user_id uuid, title text, body text, url text, dedupe text, data jsonb)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, push_private AS $$
  WITH ready AS (
    SELECT p.id, p.time_format, z.tz, l.t::date AS day
    FROM public.profiles p
    LEFT JOIN public.push_prefs pp ON pp.user_id = p.id
    CROSS JOIN LATERAL (SELECT push_private.safe_tz(p.timezone) AS tz) z
    CROSS JOIN LATERAL (SELECT p_now AT TIME ZONE z.tz AS t) l
    CROSS JOIN LATERAL (
      SELECT CASE WHEN pp.user_id IS NULL THEN '08:00' ELSE pp.today_at END AS at) a
    WHERE EXISTS (SELECT 1 FROM public.push_subscriptions s WHERE s.user_id = p.id)
      AND coalesce(pp.reminders, true)
      AND l.t >= l.t::date + a.at::time AND l.t < l.t::date + a.at::time + interval '15 minutes'
  ), items AS (
    SELECT r.*, t.*, row_number() OVER w AS n, count(*) OVER (PARTITION BY r.id) AS total
    FROM ready r CROSS JOIN LATERAL push_private.today_items(r.id, r.day, r.tz) t
    WINDOW w AS (PARTITION BY r.id ORDER BY t.times[1] NULLS LAST, t.name, t.instance_id)
  )
  SELECT i.id, i.name, push_private.today_body(i.times, i.done, i.target, i.time_format = '24h'),
         '/today?i=' || i.instance_id, 'day:' || i.instance_id || ':' || i.day,
         jsonb_build_object('instance', i.instance_id, 'day', i.day,
                            'canComplete', i.can_complete, 'silent', i.n > 1, 'ttl', 43200)
  FROM items i WHERE i.n <= 20
  UNION ALL
  SELECT i.id, '+' || (i.total - 20) || ' more today', 'See the full list', '/today',
         'more:' || i.id || ':' || i.day,
         jsonb_build_object('day', i.day, 'silent', true, 'ttl', 43200)
  FROM items i WHERE i.n = 21;
$$;

-- A set reminder carries the same data, so it replaces that activity's morning
-- notice instead of stacking on it, and can be completed from the notice.
DROP FUNCTION IF EXISTS push_private.due_reminders(timestamptz);
CREATE FUNCTION push_private.due_reminders(p_now timestamptz)
RETURNS TABLE (user_id uuid, title text, body text, url text, dedupe text, data jsonb)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, push_private AS $$
  SELECT a.user_id,
         coalesce(i.name, a.name),
         CASE WHEN t.hhmm IS NULL THEN to_char(i.scheduled_for, 'Dy, Mon FMDD')
              WHEN i.scheduled_for = z.day THEN 'Today at ' || z.label
              WHEN i.scheduled_for = z.day + 1 THEN 'Tomorrow at ' || z.label
              ELSE to_char(i.scheduled_for, 'Dy, Mon FMDD') || ' at ' || z.label END,
         CASE WHEN i.scheduled_for = z.day THEN '/today?i=' || i.id
              ELSE '/?view=day&date=' || i.scheduled_for END,
         'rem:' || i.id || ':' || coalesce(t.hhmm, '-') || ':' || extract(epoch FROM o.off)::bigint,
         CASE WHEN i.scheduled_for = z.day THEN jsonb_build_object(
           'instance', i.id, 'day', z.day,
           'canComplete', a.entry_kind IS NULL AND coalesce(a.completion_mode, 'mark') <> 'auto') END
  FROM public.activities a
  JOIN public.profiles p ON p.id = a.user_id
  JOIN public.activity_instances i ON i.activity_id = a.id
  CROSS JOIN LATERAL (
    SELECT x AS hhmm FROM unnest(a.scheduled_times) x WHERE x ~ '^([01][0-9]|2[0-3]):[0-5][0-9]'
    UNION ALL SELECT NULL WHERE coalesce(array_length(a.scheduled_times, 1), 0) = 0
  ) t
  CROSS JOIN LATERAL (SELECT push_private.reminder_offset(r) AS off
                      FROM jsonb_array_elements(a.reminders) r) o
  CROSS JOIN LATERAL (
    SELECT q.tz, (p_now AT TIME ZONE q.tz)::date AS day,
           CASE WHEN p.time_format = '24h' THEN left(t.hhmm, 5)
                ELSE to_char(left(t.hhmm, 5)::time, 'FMHH12:MI AM') END AS label
    FROM (SELECT push_private.safe_tz(p.timezone) AS tz) q
  ) z
  WHERE a.archived_at IS NULL
    AND jsonb_typeof(a.reminders) = 'array' AND a.reminders <> '[]'::jsonb
    AND i.status = 'pending'
    AND i.scheduled_for BETWEEN (p_now::date - 1) AND (p_now::date + 32)
    AND o.off IS NOT NULL
    AND ((i.scheduled_for + coalesce(left(t.hhmm, 5), '09:00')::time - o.off) AT TIME ZONE z.tz)
        BETWEEN p_now - interval '15 minutes' AND p_now
    AND EXISTS (SELECT 1 FROM public.push_subscriptions s WHERE s.user_id = a.user_id);
$$;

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

CREATE OR REPLACE FUNCTION public.claim_push_batch(p_secret text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, push_private AS $$
DECLARE result jsonb;
BEGIN
  IF NOT push_private.check_secret(p_secret) THEN RAISE EXCEPTION 'Not allowed'; END IF;
  WITH picked AS (
    SELECT id FROM push_private.queue
    WHERE sent_at IS NULL AND attempts < 3
      AND created_at > now() - interval '1 hour'
      AND (claimed_at IS NULL OR claimed_at < now() - interval '3 minutes')
    ORDER BY created_at LIMIT 200 FOR UPDATE SKIP LOCKED
  ), claimed AS (
    UPDATE push_private.queue q SET claimed_at = now(), attempts = attempts + 1
    FROM picked WHERE q.id = picked.id RETURNING q.*
  )
  SELECT jsonb_build_object(
    'publicKey', c.vapid_public, 'privateKey', c.vapid_private, 'subject', c.site_url,
    'items', coalesce((
      SELECT jsonb_agg(jsonb_build_object(
        'id', q.id, 'title', q.title, 'body', q.body, 'url', q.url, 'data', q.data,
        'devices', (SELECT coalesce(jsonb_agg(jsonb_build_object(
                      'id', s.id, 'endpoint', s.endpoint, 'p256dh', s.p256dh, 'auth', s.auth)), '[]')
                    FROM public.push_subscriptions s WHERE s.user_id = q.user_id)))
      FROM claimed q), '[]'::jsonb))
  INTO result FROM push_private.config c;
  RETURN result;
END $$;

REVOKE ALL ON ALL FUNCTIONS IN SCHEMA push_private FROM public, anon, authenticated;

-- ---- Reviews (unchanged except for dropping skills) ----------------------------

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
    'skills', '[]'::jsonb, -- read by the version deployed before this one
    'adventures', coalesce((
      SELECT jsonb_agg(jsonb_build_object('name', v.name, 'date', d.completed_on) ORDER BY d.completed_on)
      FROM public.adventure_completions d JOIN public.adventures v ON v.id = d.adventure_id
      WHERE d.user_id = auth.uid() AND d.completed_on BETWEEN p_from AND p_to), '[]'::jsonb)
  );
$$;
REVOKE ALL ON FUNCTION public.get_review_data(date, date, date) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.get_review_data(date, date, date) TO authenticated;

NOTIFY pgrst, 'reload schema';
