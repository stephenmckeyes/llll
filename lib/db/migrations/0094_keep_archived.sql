-- ===========================================================================
-- 0094_keep_archived.sql — Total View buckets follow what actually happened.
--
-- Before: Active = not archived; Past = archived + auto_archive; Archived =
-- archived + !auto_archive. So finished activities that never got archived
-- (old one-offs, auto-completed multi-day events, rhythms that ended) sat in
-- Active, and a one-off you dropped by hand landed in Past.
--
-- Now:
--   Active   = still on your calendar: an upcoming pending occurrence, or a
--              past-due one still waiting for a verdict ('mark' mode only —
--              'auto' / 'both' occurrences resolve themselves once past).
--   Archived = ONLY what you explicitly chose to keep and come back to:
--              activities.keep_archived = true (set when you Drop → Archive,
--              or "Move to Archive" later). Drafts ("Save for later") too.
--   Past     = everything else: finished, missed, ended, or dropped to Past.
--
-- 1. activities.keep_archived boolean (default false).
-- 2. Backfill: existing hand-archived rows (auto_archive = false — the old
--    "Archived" bucket) and drafts (archived with no occurrences) keep their
--    place in Archived.
-- 3. get_live_activity_ids(p_today): the caller's non-archived activities
--    that are still "on the calendar" (see Active above). SECURITY INVOKER —
--    RLS scopes it to the caller's own rows.
--
-- Safe to re-run.
-- ===========================================================================

ALTER TABLE public.activities
  ADD COLUMN IF NOT EXISTS keep_archived boolean NOT NULL DEFAULT false;

UPDATE public.activities a
SET keep_archived = true
WHERE a.archived_at IS NOT NULL
  AND a.keep_archived = false
  AND (
    a.auto_archive = false
    OR NOT EXISTS (
      SELECT 1 FROM public.activity_instances i WHERE i.activity_id = a.id
    )
  );

CREATE OR REPLACE FUNCTION public.get_live_activity_ids(p_today date)
RETURNS SETOF uuid
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = public
AS $$
  SELECT DISTINCT i.activity_id
  FROM public.activity_instances i
  JOIN public.activities a ON a.id = i.activity_id
  WHERE a.user_id = auth.uid()
    AND a.archived_at IS NULL
    AND i.status = 'pending'
    AND (
      i.scheduled_for >= p_today
      OR coalesce(a.completion_mode, 'mark') = 'mark'
    );
$$;

GRANT EXECUTE ON FUNCTION public.get_live_activity_ids(date) TO authenticated;

NOTIFY pgrst, 'reload schema';
