-- 0126: a shorter Add Activity form, planning a day, and bringing in other calendars.

-- Extra parts of the Add Activity form someone wants open from the start, whether the
-- calendar shows its tag filter, and whether to offer planning on the first open of a day.
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS add_activity_fields text[] NOT NULL DEFAULT '{}',
  ADD COLUMN IF NOT EXISTS calendar_filters boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS plan_prompt boolean NOT NULL DEFAULT false;

-- A time chosen for one occurrence on one day. The series keeps its own times, and on any
-- other day this counts for nothing.
ALTER TABLE public.activity_instances
  ADD COLUMN IF NOT EXISTS planned_on date,
  ADD COLUMN IF NOT EXISTS planned_time text,
  ADD COLUMN IF NOT EXISTS planned_end_time text;
ALTER TABLE public.activity_instances DROP CONSTRAINT IF EXISTS activity_instances_planned;
ALTER TABLE public.activity_instances ADD CONSTRAINT activity_instances_planned CHECK (
  (planned_on IS NULL) = (planned_time IS NULL)
  AND (planned_time IS NULL OR planned_time ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$')
  AND (planned_end_time IS NULL OR (planned_time IS NOT NULL AND planned_end_time ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'))
);

-- Which event of another calendar an activity came from, so importing again adds only new ones.
ALTER TABLE public.activities ADD COLUMN IF NOT EXISTS import_uid text;
CREATE UNIQUE INDEX IF NOT EXISTS activities_import_uid_idx
  ON public.activities (user_id, import_uid) WHERE import_uid IS NOT NULL;

CREATE OR REPLACE FUNCTION push_private.today_items(p_user uuid, p_today date, p_tz text)
 RETURNS TABLE(instance_id uuid, name text, times text[], done integer, target integer, needs_entry boolean, can_complete boolean)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT i.id, coalesce(nullif(i.name, ''), a.name),
         CASE WHEN i.planned_on = p_today THEN ARRAY[i.planned_time]
              ELSE coalesce(a.scheduled_times, '{}') END::text[], l.n, g.target,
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
  ORDER BY CASE WHEN i.planned_on = p_today THEN i.planned_time ELSE (a.scheduled_times)[1] END NULLS LAST, 2;
$function$;

CREATE OR REPLACE FUNCTION push_private.due_reminders(p_now timestamp with time zone)
 RETURNS TABLE(user_id uuid, title text, body text, url text, dedupe text, data jsonb)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'push_private'
AS $function$
  SELECT a.user_id,
         coalesce(i.name, a.name),
         CASE WHEN t.hhmm IS NULL THEN to_char(i.scheduled_for, 'Dy, Mon FMDD')
              WHEN t.day = z.day THEN 'Today at ' || z.label
              WHEN t.day = z.day + 1 THEN 'Tomorrow at ' || z.label
              ELSE to_char(i.scheduled_for, 'Dy, Mon FMDD') || ' at ' || z.label END,
         CASE WHEN t.day = z.day THEN '/today?i=' || i.id
              ELSE '/?view=day&date=' || i.scheduled_for END,
         'rem:' || i.id || ':' || coalesce(t.hhmm, '-') || ':' || extract(epoch FROM o.off)::bigint
           || CASE WHEN t.day <> i.scheduled_for THEN ':' || t.day ELSE '' END,
         CASE WHEN t.day = z.day THEN jsonb_build_object(
           'instance', i.id, 'day', z.day,
           'canComplete', a.entry_kind IS NULL AND coalesce(a.completion_mode, 'mark') <> 'auto') END
  FROM public.activities a
  JOIN public.profiles p ON p.id = a.user_id
  JOIN public.activity_instances i ON i.activity_id = a.id
  CROSS JOIN LATERAL (
    -- A time planned for the day replaces the usual ones.
    SELECT i.planned_time AS hhmm, i.planned_on AS day WHERE i.planned_on >= i.scheduled_for
    UNION ALL SELECT x, i.scheduled_for FROM unnest(a.scheduled_times) x
      WHERE x ~ '^([01][0-9]|2[0-3]):[0-5][0-9]' AND i.planned_on IS DISTINCT FROM i.scheduled_for
    UNION ALL SELECT NULL, i.scheduled_for
      WHERE coalesce(array_length(a.scheduled_times, 1), 0) = 0 AND i.planned_on IS DISTINCT FROM i.scheduled_for
  ) t
  CROSS JOIN LATERAL (SELECT push_private.reminder_offset(r) AS off
                      FROM jsonb_array_elements(a.reminders) r
                      -- Planning a time is asking to be told when it comes.
                      UNION SELECT interval '0' WHERE t.hhmm = i.planned_time AND t.day = i.planned_on) o
  CROSS JOIN LATERAL (
    SELECT q.tz, (p_now AT TIME ZONE q.tz)::date AS day,
           CASE WHEN p.time_format = '24h' THEN left(t.hhmm, 5)
                ELSE to_char(left(t.hhmm, 5)::time, 'FMHH12:MI AM') END AS label
    FROM (SELECT push_private.safe_tz(p.timezone) AS tz) q
  ) z
  WHERE a.archived_at IS NULL
    AND jsonb_typeof(a.reminders) = 'array' AND (a.reminders <> '[]'::jsonb OR i.planned_on IS NOT NULL)
    AND i.status = 'pending'
    AND (i.scheduled_for BETWEEN (p_now::date - 1) AND (p_now::date + 32)
         OR i.planned_on BETWEEN (p_now::date - 1) AND (p_now::date + 1))
    AND o.off IS NOT NULL
    AND ((t.day + coalesce(left(t.hhmm, 5), '09:00')::time - o.off) AT TIME ZONE z.tz)
        BETWEEN p_now - interval '15 minutes' AND p_now
    AND EXISTS (SELECT 1 FROM public.push_subscriptions s WHERE s.user_id = a.user_id);
$function$;

CREATE OR REPLACE FUNCTION public.get_instances_by_ics_token(p_token text, p_from date, p_to date)
 RETURNS TABLE(instance_id uuid, scheduled_for date, status text, override_name text, override_notes text, activity_id uuid, activity_name text, activity_notes text, scheduled_times text[], created_at timestamp with time zone, owner_timezone text)
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT
    ai.id                     AS instance_id,
    ai.scheduled_for          AS scheduled_for,
    ai.status::text           AS status,
    ai.name                   AS override_name,
    ai.notes                  AS override_notes,
    a.id                      AS activity_id,
    a.name                    AS activity_name,
    a.notes                   AS activity_notes,
    CASE WHEN ai.planned_on = ai.scheduled_for THEN ARRAY[ai.planned_time]
         ELSE a.scheduled_times END AS scheduled_times,
    ai.created_at             AS created_at,
    p.timezone                AS owner_timezone
  FROM public.profiles p
  JOIN public.activities a ON a.user_id = p.id
  JOIN public.activity_instances ai ON ai.activity_id = a.id
  WHERE p.ics_token = p_token
    AND p_token IS NOT NULL
    AND length(p_token) >= 20
    AND a.archived_at IS NULL
    AND ai.scheduled_for >= p_from
    AND ai.scheduled_for <= p_to
  ORDER BY ai.scheduled_for;
$function$;
