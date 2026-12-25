-- ===========================================================================
-- 0104_skill_tree.sql — tags feed the baseline skills everyone has.
--   tags.skill_key — which baseline skill a tag counts toward
--                    (lib/domain/skill-tree.ts). NULL = go by the tag's name;
--                    'none' = the owner took it out.
--   get_my_skill_weeks — which of the last 104 weeks each tag was active in,
--                    for the consistency score. Nothing is stored.
-- ===========================================================================

ALTER TABLE public.tags ADD COLUMN IF NOT EXISTS skill_key text;
ALTER TABLE public.tags DROP CONSTRAINT IF EXISTS tags_skill_key_valid;
ALTER TABLE public.tags ADD CONSTRAINT tags_skill_key_valid
  CHECK (skill_key IS NULL OR skill_key ~ '^[a-z_]{1,30}$');

CREATE OR REPLACE FUNCTION public.get_my_skill_weeks(p_today date)
RETURNS TABLE (tag text, weeks date[])
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = public AS $$
  SELECT t.tag, array_agg(DISTINCT date_trunc('week', i.scheduled_for)::date)
  FROM public.activities a
  JOIN public.activity_instances i ON i.activity_id = a.id
  JOIN public.completion_instances ci ON ci.instance_id = i.id
  JOIN public.completions c ON c.id = ci.completion_id AND c.deleted_at IS NULL
  CROSS JOIN LATERAL unnest(
    CASE WHEN cardinality(i.tags) > 0 THEN i.tags ELSE a.default_skill_tags END
  ) AS t(tag)
  WHERE a.user_id = auth.uid() AND i.status <> 'missed'
    AND i.scheduled_for <= p_today
    AND i.scheduled_for >= date_trunc('week', p_today)::date - 7 * 103
  GROUP BY t.tag;
$$;
REVOKE ALL ON FUNCTION public.get_my_skill_weeks(date) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_my_skill_weeks(date) TO authenticated;

NOTIFY pgrst, 'reload schema';
