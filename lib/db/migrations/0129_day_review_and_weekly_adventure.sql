-- 0129: looking back at a day, one adventure a week, and a place friends can see.

-- "Glad I did it" (true) or "Not really" (false) about one finished thing. Private.
ALTER TABLE public.activity_instances ADD COLUMN IF NOT EXISTS glad boolean;

-- One line written at the end of a day, shown when the next one is planned. Private.
CREATE TABLE IF NOT EXISTS public.day_notes (
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  day date NOT NULL,
  better text NOT NULL CHECK (char_length(better) BETWEEN 1 AND 300),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, day)
);
ALTER TABLE public.day_notes ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS day_notes_own ON public.day_notes;
CREATE POLICY day_notes_own ON public.day_notes FOR ALL TO authenticated
  USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());
REVOKE ALL ON public.day_notes FROM anon, public;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.day_notes TO authenticated;

-- The adventure offered at the end of a week's review, and what came of it. One a week;
-- one that's been offered isn't offered again.
CREATE TABLE IF NOT EXISTS public.adventure_picks (
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  week_start date NOT NULL,
  adventure_id uuid NOT NULL REFERENCES public.adventures(id) ON DELETE CASCADE,
  answer text CHECK (answer IN ('added', 'no')),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, week_start)
);
CREATE INDEX IF NOT EXISTS adventure_picks_adventure_idx ON public.adventure_picks (adventure_id);
ALTER TABLE public.adventure_picks ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS adventure_picks_own ON public.adventure_picks;
CREATE POLICY adventure_picks_own ON public.adventure_picks FOR ALL TO authenticated
  USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());
REVOKE ALL ON public.adventure_picks FROM anon, public;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.adventure_picks TO authenticated;

ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS weekly_adventure boolean NOT NULL DEFAULT true;

-- Where something happens is part of the activity, so friends it's shared with see it too.
-- A day's own place only goes along when progress is shared, like the rest of that day.
DROP FUNCTION IF EXISTS public.get_shared_with_me();
CREATE FUNCTION public.get_shared_with_me()
 RETURNS TABLE(share_id uuid, activity_id uuid, owner_id uuid, owner_username text, owner_display_name text, share_progress boolean, name text, notes text, rhythm jsonb, priority smallint, scheduled_times text[], scheduled_end_times text[], default_skill_tags text[], start_date date, end_date date, archived_at timestamp with time zone, created_at timestamp with time zone, place text)
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT
    s.id, a.id, s.owner_id, p.username, p.display_name, s.share_progress,
    a.name, a.notes, a.rhythm, a.priority,
    a.scheduled_times, a.scheduled_end_times,
    a.default_skill_tags, a.start_date, a.end_date, a.archived_at,
    s.created_at, a.place
  FROM public.activity_shares s
  JOIN public.activities a ON a.id = s.activity_id
  JOIN public.profiles p ON p.id = s.owner_id
  WHERE s.shared_with_id = auth.uid()
  ORDER BY s.created_at DESC;
$function$;
REVOKE ALL ON FUNCTION public.get_shared_with_me() FROM public, anon;
GRANT EXECUTE ON FUNCTION public.get_shared_with_me() TO authenticated, service_role;

DROP FUNCTION IF EXISTS public.get_shared_instances_with_me(date, date);
CREATE FUNCTION public.get_shared_instances_with_me(p_from date, p_to date)
 RETURNS TABLE(owner_id uuid, activity_id uuid, instance_id uuid, scheduled_for date, status text, completion_count integer, completion_dates date[], comment text, place text)
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT
    s.owner_id,
    a.id            AS activity_id,
    ai.id           AS instance_id,
    ai.scheduled_for,
    ai.status::text AS status,
    COALESCE(cc.cnt, 0)::integer       AS completion_count,
    COALESCE(cc.dates, ARRAY[]::date[]) AS completion_dates,
    ai.comment                          AS comment,
    ai.place                            AS place
  FROM public.activity_shares s
  JOIN public.activities a          ON a.id = s.activity_id
  JOIN public.activity_instances ai ON ai.activity_id = a.id
  JOIN public.profiles op           ON op.id = s.owner_id
  LEFT JOIN LATERAL (
    SELECT
      COUNT(*)::integer AS cnt,
      ARRAY_AGG(
        ((c.occurred_at AT TIME ZONE COALESCE(op.timezone, 'UTC'))::date)
        ORDER BY c.occurred_at
      ) AS dates
    FROM public.completion_instances ci
    JOIN public.completions c
      ON c.id = ci.completion_id AND c.deleted_at IS NULL
    WHERE ci.instance_id = ai.id
  ) cc ON TRUE
  WHERE s.shared_with_id = auth.uid()
    AND s.share_progress = true
    AND a.archived_at IS NULL
    AND ai.scheduled_for >= p_from
    AND ai.scheduled_for <= p_to
  ORDER BY ai.scheduled_for;
$function$;
REVOKE ALL ON FUNCTION public.get_shared_instances_with_me(date, date) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.get_shared_instances_with_me(date, date) TO authenticated, service_role;

-- Each row of a review also carries "glad": [activity, date, status, tags, glad].
CREATE OR REPLACE FUNCTION public.get_review_data(p_prev_from date, p_from date, p_to date)
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO 'public'
AS $function$
  WITH inst AS (
    SELECT i.id, i.activity_id, i.scheduled_for, i.status::text AS status, i.glad,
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
      SELECT jsonb_agg(jsonb_build_array(activity_id, scheduled_for, status, to_jsonb(tags), glad)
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
$function$;

NOTIFY pgrst, 'reload schema';
