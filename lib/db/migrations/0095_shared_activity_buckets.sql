-- ===========================================================================
-- 0095_shared_activity_buckets.sql — friend Total View parity with 0094.
--
-- get_shared_activity_buckets(p_today): for every activity shared WITH the
-- caller, its Total View bucket computed the same way as the owner's own
-- (0094): 'active' (still on the owner's calendar), 'archived' (the owner
-- saved it to Archive on purpose), or 'past' (everything else).
--
-- SECURITY DEFINER (the caller can't read the owner's rows directly), but it
-- only returns rows the caller has an activity_shares row for, and only the
-- bucket label — no dates, statuses, or other occurrence data.
-- ===========================================================================

CREATE OR REPLACE FUNCTION public.get_shared_activity_buckets(p_today date)
RETURNS TABLE (activity_id uuid, bucket text)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT DISTINCT
    a.id,
    CASE
      WHEN a.archived_at IS NOT NULL THEN
        CASE WHEN a.keep_archived THEN 'archived' ELSE 'past' END
      WHEN EXISTS (
        SELECT 1 FROM public.activity_instances i
        WHERE i.activity_id = a.id
          AND i.status = 'pending'
          AND (
            i.scheduled_for >= p_today
            OR coalesce(a.completion_mode, 'mark') = 'mark'
          )
      ) THEN 'active'
      ELSE 'past'
    END
  FROM public.activity_shares s
  JOIN public.activities a ON a.id = s.activity_id
  WHERE s.shared_with_id = auth.uid();
$$;

REVOKE ALL ON FUNCTION public.get_shared_activity_buckets(date) FROM public;
GRANT EXECUTE ON FUNCTION public.get_shared_activity_buckets(date) TO authenticated;

NOTIFY pgrst, 'reload schema';
