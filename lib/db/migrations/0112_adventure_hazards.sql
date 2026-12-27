-- ---------------------------------------------------------------------------
-- 0112_adventure_hazards.sql
--
-- Condition reports say what was there instead of good / fair / poor: any
-- number of hazards for the day, and an empty list means "no hazards seen".
-- (Lasting terrain, such as cliffs and climbing, stays in terrain checks: 0107.)
-- No reports existed when this ran, so nothing is converted.
--
-- Phone notices about an invitation now open that invitation.
-- ---------------------------------------------------------------------------

DROP FUNCTION IF EXISTS public.get_adventure_latest_conditions();
DROP FUNCTION IF EXISTS public.get_adventure_conditions(uuid);

ALTER TABLE public.adventure_conditions
  DROP COLUMN status,
  ADD COLUMN hazards text[] NOT NULL,
  ADD CONSTRAINT adventure_conditions_hazards_check CHECK (
    array_position(hazards, NULL) IS NULL
    AND hazards <@ ARRAY['closed','avalanche','wildlife','water','rockfall','ice','blocked','lost','other']
    AND cardinality(hazards) <= 9
    AND (NOT ('other' = ANY (hazards)) OR body IS NOT NULL)
  );

CREATE FUNCTION public.get_adventure_conditions(p_adventure_id uuid)
RETURNS TABLE (id uuid, user_id uuid, username text, display_name text,
               observed_on date, hazards text[], body text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT c.id, c.user_id, p.username, p.display_name, c.observed_on, c.hazards, c.body
  FROM public.adventure_conditions c
  JOIN public.adventures a ON a.id = c.adventure_id
  LEFT JOIN public.profiles p ON p.id = c.user_id
  WHERE auth.uid() IS NOT NULL
    AND c.adventure_id = p_adventure_id
    AND a.status = 'approved'
  ORDER BY c.observed_on DESC, c.created_at DESC
  LIMIT 20;
$$;
REVOKE ALL ON FUNCTION public.get_adventure_conditions(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_adventure_conditions(uuid) TO authenticated;

-- Every recent report, for the list: a newer "no hazards seen" must not hide
-- yesterday's bear. The app decides exactly what is still recent.
CREATE FUNCTION public.get_recent_adventure_hazards()
RETURNS TABLE (adventure_id uuid, observed_on date, hazards text[])
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT c.adventure_id, c.observed_on, c.hazards
  FROM public.adventure_conditions c
  JOIN public.adventures a ON a.id = c.adventure_id
  WHERE auth.uid() IS NOT NULL AND a.status = 'approved'
    AND c.observed_on >= current_date - 16;
$$;
REVOKE ALL ON FUNCTION public.get_recent_adventure_hazards() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_recent_adventure_hazards() TO authenticated;

CREATE OR REPLACE FUNCTION push_private.on_social() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, push_private AS $$
DECLARE v_name text;
BEGIN
  IF TG_TABLE_NAME = 'messages' THEN
    PERFORM push_private.enqueue(NEW.recipient_id, 'messages', push_private.person(NEW.sender_id),
      CASE WHEN NEW.is_help_request THEN 'Asked for your help'
           WHEN NEW.is_share_notification THEN 'Shared something with you'
           ELSE 'Sent you a message' END,
      '/notifications', 'msg:' || NEW.id);
  ELSIF TG_TABLE_NAME = 'friendships' THEN
    IF NEW.status = 'pending' THEN
      PERFORM push_private.enqueue(NEW.addressee_id, 'social', push_private.person(NEW.requester_id),
        'Sent you a friend request', '/notifications', 'fr:' || NEW.id);
    END IF;
  ELSIF TG_TABLE_NAME = 'community_invites' THEN
    SELECT name INTO v_name FROM public.communities WHERE id = NEW.community_id;
    PERFORM push_private.enqueue(NEW.invited_user_id, 'social', coalesce(v_name, 'A community'),
      push_private.person(NEW.invited_by) || ' invited you to join', '/notifications', 'ci:' || NEW.id);
  ELSIF TG_TABLE_NAME = 'invitation_activity_notices' THEN
    SELECT name INTO v_name FROM public.invitations WHERE id = NEW.invitation_id;
    PERFORM push_private.enqueue(NEW.user_id, 'social', coalesce(v_name, 'Invitation'),
      push_private.person(NEW.actor_id) || CASE NEW.kind WHEN 'new' THEN ' invited you'
        WHEN 'joined' THEN ' is coming' ELSE ' can''t make it' END,
      '/friends/invitations?open=' || NEW.invitation_id, 'ia:' || NEW.id);
  ELSIF TG_TABLE_NAME = 'invitation_change_notices' THEN
    SELECT name INTO v_name FROM public.invitations WHERE id = NEW.invitation_id;
    PERFORM push_private.enqueue(NEW.user_id, 'social', coalesce(v_name, 'Invitation'),
      CASE WHEN NEW.kind = 'cancelled' THEN 'Cancelled' ELSE 'The plan changed' END,
      '/notifications', 'ic:' || NEW.id);
  END IF;
  RETURN NULL;
EXCEPTION WHEN OTHERS THEN
  RETURN NULL;
END $$;

NOTIFY pgrst, 'reload schema';
