-- 0131: nothing completes itself (asked for Dec 30, 2026). Your own activities went that
-- way in 0130; this does the same for a group's, and for events brought in from another
-- calendar. What already completed itself stays completed.
-- auto_complete_community_past_due (0066) isn't called any more.
UPDATE community_owned_activities SET auto_resolve = false WHERE auto_resolve;
UPDATE activities SET completion_mode = 'mark', auto_resolve = false
WHERE completion_mode IS DISTINCT FROM 'mark' OR auto_resolve;

-- Where a group's activity happens: the same line your own activities have (0128).
ALTER TABLE community_owned_activities ADD COLUMN IF NOT EXISTS place text
  CHECK (place IS NULL OR char_length(place) <= 120);

CREATE OR REPLACE FUNCTION public.set_community_activity_place(p_activity_id uuid, p_place text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_community uuid;
BEGIN
  SELECT community_id INTO v_community
  FROM public.community_owned_activities WHERE id = p_activity_id;
  IF v_community IS NULL OR auth.uid() IS NULL
     OR NOT public.has_community_permission(v_community, auth.uid(), 'can_add_activities') THEN
    RAISE EXCEPTION 'not permitted';
  END IF;
  UPDATE public.community_owned_activities
     SET place = NULLIF(btrim(p_place), '')
   WHERE id = p_activity_id;
END;
$$;
REVOKE ALL ON FUNCTION public.set_community_activity_place(uuid, text) FROM public;
GRANT EXECUTE ON FUNCTION public.set_community_activity_place(uuid, text) TO authenticated;
