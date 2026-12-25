-- ===========================================================================
-- 0099_levels.sql — Levels v1. Each tag is a skill; XP is CALCULATED from
-- completions at read time (lib/domain/levels.ts), never stored, so the
-- formula can change without touching anyone's history.
--
--   tags.counts_as_skill   — owner can take a tag off the Levels page.
--   get_my_skill_totals()  — per tag: completions, last-28-day completions,
--                            last day. Uses the occurrence's own tags (its
--                            snapshot), or the activity's when it has none.
--                            Occurrences marked missed don't count.
--   get_my_skill_activities(tag) — what earned it, biggest first.
-- Both are SECURITY INVOKER: RLS limits them to the caller's own rows.
-- ===========================================================================

ALTER TABLE public.tags
  ADD COLUMN IF NOT EXISTS counts_as_skill boolean NOT NULL DEFAULT true;

CREATE OR REPLACE FUNCTION public.get_my_skill_totals(p_today date)
RETURNS TABLE (tag text, total integer, recent integer, last_on date)
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = public
AS $$
  SELECT t.tag,
         count(DISTINCT c.id)::int,
         (count(DISTINCT c.id) FILTER (WHERE i.scheduled_for > p_today - 28))::int,
         max(i.scheduled_for)
  FROM public.activities a
  JOIN public.activity_instances i ON i.activity_id = a.id
  JOIN public.completion_instances ci ON ci.instance_id = i.id
  JOIN public.completions c ON c.id = ci.completion_id AND c.deleted_at IS NULL
  CROSS JOIN LATERAL unnest(
    CASE WHEN cardinality(i.tags) > 0 THEN i.tags ELSE a.default_skill_tags END
  ) AS t(tag)
  WHERE a.user_id = auth.uid() AND i.status <> 'missed'
  GROUP BY t.tag;
$$;
REVOKE ALL ON FUNCTION public.get_my_skill_totals(date) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_my_skill_totals(date) TO authenticated;

CREATE OR REPLACE FUNCTION public.get_my_skill_activities(p_tag text)
RETURNS TABLE (activity_id uuid, name text, total integer)
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = public
AS $$
  SELECT a.id, a.name, count(DISTINCT c.id)::int AS total
  FROM public.activities a
  JOIN public.activity_instances i ON i.activity_id = a.id
  JOIN public.completion_instances ci ON ci.instance_id = i.id
  JOIN public.completions c ON c.id = ci.completion_id AND c.deleted_at IS NULL
  WHERE a.user_id = auth.uid() AND i.status <> 'missed'
    AND p_tag = ANY (CASE WHEN cardinality(i.tags) > 0 THEN i.tags ELSE a.default_skill_tags END)
  GROUP BY a.id, a.name
  ORDER BY total DESC, a.name
  LIMIT 20;
$$;
REVOKE ALL ON FUNCTION public.get_my_skill_activities(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_my_skill_activities(text) TO authenticated;

NOTIFY pgrst, 'reload schema';
