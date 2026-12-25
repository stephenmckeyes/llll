-- ===========================================================================
-- 0101_shared_entries.sql — friends see the workout / form of an activity
-- shared with them, plus what was logged.
--
-- get_shared_activity_entries(activity): one jsonb for an activity shared WITH
-- the caller, or NULL when it isn't shared with them / has no form or workout:
--   { kind, schema, entries: [{ completionId, occurredAt, scheduledFor, entry }] }
--
-- The plan / questions follow the share itself. Logged results are progress,
-- so — like occurrences and comments — they are only included when the owner
-- shares progress (activity_shares.share_progress).
--
-- SECURITY DEFINER because the caller can't read the owner's rows directly;
-- the only way in is an activity_shares row naming the caller.
-- ===========================================================================

CREATE OR REPLACE FUNCTION public.get_shared_activity_entries(
  p_activity_id uuid,
  p_limit       integer DEFAULT 200
)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT jsonb_build_object(
    'kind', a.entry_kind,
    'schema', a.entry_schema,
    'entries', CASE WHEN s.share_progress THEN COALESCE((
      SELECT jsonb_agg(
        jsonb_build_object(
          'completionId', e.id,
          'occurredAt', e.occurred_at,
          'scheduledFor', e.scheduled_for,
          'entry', e.entry
        ) ORDER BY e.scheduled_for DESC, e.occurred_at DESC
      )
      FROM (
        SELECT c.id, c.occurred_at, ai.scheduled_for, c.entry
        FROM public.activity_instances ai
        JOIN public.completion_instances ci ON ci.instance_id = ai.id
        JOIN public.completions c ON c.id = ci.completion_id
        WHERE ai.activity_id = a.id
          AND c.deleted_at IS NULL
          AND c.entry IS NOT NULL
        ORDER BY ai.scheduled_for DESC, c.occurred_at DESC
        LIMIT LEAST(GREATEST(COALESCE(p_limit, 200), 1), 500)
      ) e
    ), '[]'::jsonb) ELSE '[]'::jsonb END
  )
  FROM public.activity_shares s
  JOIN public.activities a ON a.id = s.activity_id
  WHERE s.activity_id = p_activity_id
    AND s.shared_with_id = auth.uid()
    AND a.entry_kind IS NOT NULL
  LIMIT 1;
$$;

REVOKE ALL ON FUNCTION public.get_shared_activity_entries(uuid, integer) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.get_shared_activity_entries(uuid, integer) TO authenticated;

NOTIFY pgrst, 'reload schema';
