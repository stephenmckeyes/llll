-- 0119: groups, clubs and guilds become one thing, a group that is private or
-- public (user, Dec 28). `kind` stays as a column holding 'group' so older code
-- and the read functions that return it keep working.
ALTER TABLE public.communities DROP CONSTRAINT IF EXISTS communities_group_defaults;
UPDATE public.communities SET kind = 'group' WHERE kind <> 'group';
ALTER TABLE public.communities ALTER COLUMN kind SET DEFAULT 'group';
ALTER TABLE public.communities DROP CONSTRAINT IF EXISTS communities_kind_check;
ALTER TABLE public.communities ADD CONSTRAINT communities_kind_check CHECK (kind = 'group');
-- "Anyone can join" makes no sense for something nobody can find.
ALTER TABLE public.communities DROP CONSTRAINT IF EXISTS communities_private_not_open;
ALTER TABLE public.communities ADD CONSTRAINT communities_private_not_open
  CHECK (visibility = 'public' OR join_policy <> 'open');

-- Same name and arguments as before; p_kind is ignored.
DROP FUNCTION IF EXISTS public.create_community(text, text, text, text, text, text);
CREATE FUNCTION public.create_community(
  p_name text,
  p_description text DEFAULT NULL,
  p_handle text DEFAULT NULL,
  p_visibility text DEFAULT 'private',
  p_join_policy text DEFAULT 'invite',
  p_kind text DEFAULT 'group'
) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_id uuid;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'not authenticated'; END IF;
  INSERT INTO public.communities (name, description, handle, visibility, join_policy, created_by)
  VALUES (
    p_name, NULLIF(TRIM(p_description), ''), NULLIF(TRIM(LOWER(p_handle)), ''), p_visibility,
    CASE WHEN p_visibility = 'private' AND p_join_policy = 'open' THEN 'application' ELSE p_join_policy END,
    v_uid)
  RETURNING id INTO v_id;
  INSERT INTO public.community_members (community_id, user_id, role) VALUES (v_id, v_uid, 'leader');
  RETURN v_id;
END $$;
REVOKE ALL ON FUNCTION public.create_community(text, text, text, text, text, text) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.create_community(text, text, text, text, text, text) TO authenticated;

CREATE OR REPLACE FUNCTION public.set_community_join_policy(p_community_id uuid, p_policy text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'not authenticated'; END IF;
  IF NOT public.is_community_leadership(p_community_id, auth.uid()) THEN RAISE EXCEPTION 'not permitted'; END IF;
  IF p_policy NOT IN ('open', 'application', 'invite') THEN RAISE EXCEPTION 'invalid join policy: %', p_policy; END IF;
  IF p_policy = 'open' AND EXISTS (
    SELECT 1 FROM public.communities WHERE id = p_community_id AND visibility = 'private') THEN
    RAISE EXCEPTION 'Make the group public first.';
  END IF;
  UPDATE public.communities SET join_policy = p_policy, updated_at = now() WHERE id = p_community_id;
END $$;

-- Going private turns "anyone can join" into "ask to join".
CREATE OR REPLACE FUNCTION public.set_community_visibility(p_community_id uuid, p_visibility text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'not authenticated'; END IF;
  IF NOT public.is_community_leadership(p_community_id, auth.uid()) THEN RAISE EXCEPTION 'not permitted'; END IF;
  IF p_visibility NOT IN ('private', 'public') THEN RAISE EXCEPTION 'invalid visibility: %', p_visibility; END IF;
  UPDATE public.communities
  SET visibility = p_visibility,
      join_policy = CASE WHEN p_visibility = 'private' AND join_policy = 'open' THEN 'application' ELSE join_policy END,
      updated_at = now()
  WHERE id = p_community_id;
END $$;

NOTIFY pgrst, 'reload schema';
