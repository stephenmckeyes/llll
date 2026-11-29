-- 0091 — per-user mute for "new invitation" notices.
--
-- profiles.notify_new_invitations (default true = today's behavior). When a
-- user turns it off, _invitation_fanout (used by the new-invitation and
-- audience-added triggers from 0088/0090) skips them. Joined/left notices to
-- hosts and change notices to attendees are unaffected.

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS notify_new_invitations boolean NOT NULL DEFAULT true;

CREATE OR REPLACE FUNCTION public._invitation_fanout(
  p_host uuid, p_audiences text[], p_community_ids uuid[]
) RETURNS TABLE (user_id uuid)
LANGUAGE sql
SECURITY DEFINER
STABLE
SET search_path = public
AS $$
  SELECT DISTINCT x.uid FROM (
    SELECT CASE WHEN f.requester_id = p_host THEN f.addressee_id ELSE f.requester_id END AS uid
    FROM public.friendships f
    WHERE 'friends' = ANY (p_audiences)
      AND f.status = 'accepted'
      AND (f.requester_id = p_host OR f.addressee_id = p_host)
    UNION
    SELECT m.user_id
    FROM public.community_members m
    WHERE 'community' = ANY (p_audiences)
      AND m.community_id = ANY (p_community_ids)
  ) x
  WHERE x.uid <> p_host
    AND NOT EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = x.uid AND p.notify_new_invitations = false
    );
$$;
REVOKE ALL ON FUNCTION public._invitation_fanout(uuid, text[], uuid[]) FROM public;

NOTIFY pgrst, 'reload schema';
