-- 0127: activities brought in from another calendar stay out of the calendar Mission shows
-- to other apps. They're already there, so they'd appear twice.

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
    AND a.import_uid IS NULL
    AND ai.scheduled_for >= p_from
    AND ai.scheduled_for <= p_to
  ORDER BY ai.scheduled_for;
$function$;
