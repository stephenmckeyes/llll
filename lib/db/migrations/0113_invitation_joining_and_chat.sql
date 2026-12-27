-- ---------------------------------------------------------------------------
-- 0113_invitation_joining_and_chat.sql
--
--   friend_prefs          best friends + the order of YOUR friends list. Private.
--                         (The old friendships.sort_order was shared by both
--                         people, and only one of them could save it.)
--   audience 'people'     chosen friends only (invitation_invitees)
--   invitation_details    online links and private directions, readable only by
--                         whoever runs it and people going. location_name is what
--                         everyone sees: a private place gives its area, with a
--                         rough point for distance (the app rounds it to ~1 km).
--   join_mode 'approval'  ask first; the host accepts or declines
--   invitation_messages   one chat for everyone going, plus a private one between
--                         each person and the host (thread_user_id = that person)
--   time_zone             what an online invitation's times are in; the app shows
--                         them in the viewer's own. NULL for places.
-- ---------------------------------------------------------------------------

-- Friends -------------------------------------------------------------------
CREATE TABLE public.friend_prefs (
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  friend_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  best boolean NOT NULL DEFAULT false,
  sort_order int,
  PRIMARY KEY (user_id, friend_id),
  CHECK (user_id <> friend_id)
);
ALTER TABLE public.friend_prefs ENABLE ROW LEVEL SECURITY;
CREATE POLICY friend_prefs_own ON public.friend_prefs FOR ALL TO authenticated
  USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());
REVOKE ALL ON public.friend_prefs FROM anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.friend_prefs TO authenticated;
-- Only the person who got the request could ever save an order.
INSERT INTO public.friend_prefs (user_id, friend_id, sort_order)
SELECT addressee_id, requester_id, sort_order FROM public.friendships
WHERE status = 'accepted' AND sort_order IS NOT NULL
ON CONFLICT DO NOTHING;

-- Invitations ---------------------------------------------------------------
ALTER TABLE public.invitations
  ADD COLUMN join_mode text NOT NULL DEFAULT 'open' CHECK (join_mode IN ('open', 'approval')),
  ADD COLUMN time_zone text;
ALTER TABLE public.invitations DROP CONSTRAINT invitations_audiences_valid;
ALTER TABLE public.invitations ADD CONSTRAINT invitations_audiences_valid CHECK (
  cardinality(audiences) >= 1
  AND audiences <@ ARRAY['friends', 'people', 'community', 'nearby', 'public']);
ALTER TABLE public.invitations DROP CONSTRAINT invitations_community_host_not_friends;
ALTER TABLE public.invitations ADD CONSTRAINT invitations_community_host_not_friends CHECK (
  host_community_id IS NULL OR NOT (audiences && ARRAY['friends', 'people']));

CREATE TABLE public.invitation_details (
  invitation_id uuid PRIMARY KEY REFERENCES public.invitations(id) ON DELETE CASCADE,
  body text NOT NULL CHECK (char_length(body) BETWEEN 1 AND 500)
);
CREATE TABLE public.invitation_invitees (
  invitation_id uuid NOT NULL REFERENCES public.invitations(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  PRIMARY KEY (invitation_id, user_id)
);
CREATE TABLE public.invitation_requests (
  invitation_id uuid NOT NULL REFERENCES public.invitations(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'declined')),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (invitation_id, user_id)
);
CREATE TABLE public.invitation_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  invitation_id uuid NOT NULL REFERENCES public.invitations(id) ON DELETE CASCADE,
  -- NULL = everyone going; else the private chat between this person and the host.
  thread_user_id uuid REFERENCES auth.users(id) ON DELETE CASCADE,
  sender_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  body text NOT NULL CHECK (char_length(body) BETWEEN 1 AND 2000),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX invitation_messages_thread ON public.invitation_messages (invitation_id, thread_user_id, created_at);
CREATE INDEX invitation_messages_sender ON public.invitation_messages (sender_id, created_at);

-- Everything here goes through the functions below, except reading details.
ALTER TABLE public.invitation_details ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.invitation_invitees ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.invitation_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.invitation_messages ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.invitation_details, public.invitation_invitees,
  public.invitation_requests, public.invitation_messages FROM anon, authenticated;
GRANT SELECT ON public.invitation_details TO authenticated;
CREATE POLICY invitation_details_select ON public.invitation_details FOR SELECT TO authenticated USING (
  public.can_manage_invitation(invitation_id, auth.uid())
  OR EXISTS (SELECT 1 FROM public.invitation_attendees a
             WHERE a.invitation_id = invitation_details.invitation_id AND a.user_id = auth.uid()));

ALTER TABLE public.invitation_activity_notices
  ADD COLUMN thread_user_id uuid REFERENCES auth.users(id) ON DELETE CASCADE,
  DROP CONSTRAINT invitation_activity_notices_kind_check,
  ADD CONSTRAINT invitation_activity_notices_kind_check CHECK (
    kind IN ('new', 'joined', 'left', 'requested', 'accepted', 'declined', 'message'));
-- One waiting notice per chat, however many messages.
CREATE UNIQUE INDEX invitation_message_notice_once ON public.invitation_activity_notices
  (invitation_id, user_id, COALESCE(thread_user_id, '00000000-0000-0000-0000-000000000000'::uuid))
  WHERE kind = 'message' AND dismissed_at IS NULL;

-- Existing links and directions were readable by everyone: hide them now. A
-- maintenance change, so nobody is notified.
ALTER TABLE public.invitations DISABLE TRIGGER USER;
INSERT INTO public.invitation_details (invitation_id, body)
  SELECT id, location_name FROM public.invitations WHERE location_kind <> 'public';
UPDATE public.invitations i SET
  location_name = CASE WHEN location_kind = 'online' THEN 'Online' ELSE 'Private place' END,
  time_zone = CASE WHEN location_kind = 'online'
    THEN (SELECT COALESCE(p.timezone, 'UTC') FROM public.profiles p WHERE p.id = i.host_user_id) END
  WHERE location_kind <> 'public';
ALTER TABLE public.invitations ENABLE TRIGGER USER;

-- Who sees it ---------------------------------------------------------------
CREATE FUNCTION public._invitation_invited(p_id uuid, p_host uuid, p_audiences text[], p_user uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT 'people' = ANY (p_audiences)
    AND EXISTS (SELECT 1 FROM public.invitation_invitees v WHERE v.invitation_id = p_id AND v.user_id = p_user)
    AND public._are_friends(p_host, p_user);
$$;
REVOKE ALL ON FUNCTION public._invitation_invited(uuid, uuid, text[], uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public._invitation_invited(uuid, uuid, text[], uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.can_view_invitation(p_invitation_id uuid, p_user uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT EXISTS (
    SELECT 1 FROM public.invitations i
    WHERE i.id = p_invitation_id
      AND (
        i.host_user_id = p_user
        OR 'nearby' = ANY (i.audiences)
        OR public._invitation_audience_grants(i.host_user_id, i.audiences, i.audience_community_ids, p_user)
        OR public._invitation_invited(i.id, i.host_user_id, i.audiences, p_user)
        OR (i.host_community_id IS NOT NULL
            AND public.has_community_permission(i.host_community_id, p_user, 'can_add_activities'))
        OR EXISTS (SELECT 1 FROM public.invitation_attendees a
                   WHERE a.invitation_id = i.id AND a.user_id = p_user)
      )
  );
$function$;

DROP POLICY invitations_select ON public.invitations;
CREATE POLICY invitations_select ON public.invitations FOR SELECT TO authenticated USING (
  host_user_id = auth.uid()
  OR 'nearby' = ANY (audiences)
  OR public._invitation_audience_grants(host_user_id, audiences, audience_community_ids, auth.uid())
  OR public._invitation_invited(id, host_user_id, audiences, auth.uid())
  OR (host_community_id IS NOT NULL
      AND public.has_community_permission(host_community_id, auth.uid(), 'can_add_activities'))
  OR EXISTS (SELECT 1 FROM public.invitation_attendees a
             WHERE a.invitation_id = invitations.id AND a.user_id = auth.uid()));

CREATE OR REPLACE FUNCTION public.sync_invitation_legacy_audience()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
BEGIN
  -- A legacy writer that only set `audience` → derive the arrays from it.
  IF cardinality(NEW.audiences) = 0 THEN
    NEW.audiences := ARRAY[NEW.audience];
    NEW.audience_community_ids := CASE
      WHEN NEW.audience = 'community' AND NEW.audience_community_id IS NOT NULL
        THEN ARRAY[NEW.audience_community_id] ELSE '{}'::uuid[] END;
  END IF;
  -- De-dupe (order-preserving isn't needed for these sets).
  NEW.audiences := ARRAY(SELECT DISTINCT unnest(NEW.audiences));
  NEW.audience_community_ids := ARRAY(SELECT DISTINCT unnest(NEW.audience_community_ids));
  -- Primary audience: the broadest-reaching one present.
  NEW.audience := CASE
    WHEN 'public'    = ANY (NEW.audiences) THEN 'public'
    WHEN 'community' = ANY (NEW.audiences) THEN 'community'
    WHEN 'friends'   = ANY (NEW.audiences) THEN 'friends'
    WHEN 'people'    = ANY (NEW.audiences) THEN 'friends'
    ELSE 'nearby' END;
  NEW.audience_community_id := NEW.audience_community_ids[1];
  RETURN NEW;
END;
$function$;

-- Change notices ------------------------------------------------------------
-- Add a change to each attendee's waiting notice, keeping the first "from".
CREATE FUNCTION public._invitation_note_change(p_id uuid, p_editor uuid, p_diff jsonb)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  r record;
  v_existing record;
  v_merged jsonb;
BEGIN
  IF p_diff = '{}'::jsonb THEN RETURN; END IF;
  FOR r IN
    SELECT a.user_id FROM public.invitation_attendees a
    WHERE a.invitation_id = p_id AND a.user_id IS DISTINCT FROM p_editor
  LOOP
    SELECT id, changes INTO v_existing FROM public.invitation_change_notices
    WHERE invitation_id = p_id AND user_id = r.user_id AND resolved_at IS NULL;
    IF v_existing.id IS NULL THEN
      INSERT INTO public.invitation_change_notices (invitation_id, user_id, kind, changes)
      VALUES (p_id, r.user_id, 'updated', p_diff);
    ELSE
      SELECT v_existing.changes || COALESCE(jsonb_object_agg(d.key, jsonb_build_object(
               'from', COALESCE(v_existing.changes -> d.key -> 'from', d.value -> 'from'),
               'to', d.value -> 'to')), '{}'::jsonb)
        INTO v_merged FROM jsonb_each(p_diff) d;
      UPDATE public.invitation_change_notices
      SET changes = v_merged, kind = 'updated', updated_at = now() WHERE id = v_existing.id;
    END IF;
  END LOOP;
END $$;
REVOKE ALL ON FUNCTION public._invitation_note_change(uuid, uuid, jsonb) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.notify_invitation_attendees()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_editor uuid := auth.uid();
  v_diff jsonb := '{}'::jsonb;
  r record;
BEGIN
  -- Cancelled (archived) → cancellation notice, replacing any pending update.
  IF NEW.archived_at IS NOT NULL AND OLD.archived_at IS NULL THEN
    FOR r IN
      SELECT a.user_id FROM public.invitation_attendees a
      WHERE a.invitation_id = NEW.id
        AND a.user_id IS DISTINCT FROM v_editor
    LOOP
      INSERT INTO public.invitation_change_notices (invitation_id, user_id, kind)
      VALUES (NEW.id, r.user_id, 'cancelled')
      ON CONFLICT (invitation_id, user_id) WHERE resolved_at IS NULL
      DO UPDATE SET kind = 'cancelled', updated_at = now();
    END LOOP;
    RETURN NEW;
  END IF;

  -- Edits to an archived invitation (or a restore) don't notify.
  IF NEW.archived_at IS NOT NULL OR OLD.archived_at IS NOT NULL THEN
    RETURN NEW;
  END IF;

  IF NEW.name IS DISTINCT FROM OLD.name THEN
    v_diff := v_diff || jsonb_build_object('name', jsonb_build_object('from', OLD.name, 'to', NEW.name));
  END IF;
  IF NEW.notes IS DISTINCT FROM OLD.notes THEN
    v_diff := v_diff || jsonb_build_object('notes', jsonb_build_object('from', OLD.notes, 'to', NEW.notes));
  END IF;
  IF NEW.rhythm IS DISTINCT FROM OLD.rhythm THEN
    v_diff := v_diff || jsonb_build_object('rhythm', jsonb_build_object('from', OLD.rhythm, 'to', NEW.rhythm));
  END IF;
  IF NEW.start_date IS DISTINCT FROM OLD.start_date THEN
    v_diff := v_diff || jsonb_build_object('start_date', jsonb_build_object('from', OLD.start_date, 'to', NEW.start_date));
  END IF;
  IF NEW.end_date IS DISTINCT FROM OLD.end_date THEN
    v_diff := v_diff || jsonb_build_object('end_date', jsonb_build_object('from', OLD.end_date, 'to', NEW.end_date));
  END IF;
  IF NEW.scheduled_times IS DISTINCT FROM OLD.scheduled_times
     OR NEW.scheduled_end_times IS DISTINCT FROM OLD.scheduled_end_times THEN
    v_diff := v_diff || jsonb_build_object('times', jsonb_build_object(
      'from', jsonb_build_object('starts', to_jsonb(OLD.scheduled_times), 'ends', to_jsonb(OLD.scheduled_end_times)),
      'to',   jsonb_build_object('starts', to_jsonb(NEW.scheduled_times), 'ends', to_jsonb(NEW.scheduled_end_times))));
  END IF;
  IF NEW.default_skill_tags IS DISTINCT FROM OLD.default_skill_tags THEN
    v_diff := v_diff || jsonb_build_object('tags', jsonb_build_object('from', to_jsonb(OLD.default_skill_tags), 'to', to_jsonb(NEW.default_skill_tags)));
  END IF;
  IF NEW.location_name IS DISTINCT FROM OLD.location_name THEN
    v_diff := v_diff || jsonb_build_object('location', jsonb_build_object('from', OLD.location_name, 'to', NEW.location_name));
  END IF;

  -- Online times are in this zone (NULL elsewhere), so it moves the times too.
  IF NEW.time_zone IS DISTINCT FROM OLD.time_zone THEN
    v_diff := v_diff || jsonb_build_object('zone', jsonb_build_object('from', OLD.time_zone, 'to', NEW.time_zone));
  END IF;

  PERFORM public._invitation_note_change(NEW.id, v_editor, v_diff);
  RETURN NEW;
END;
$function$;

-- The parts of an invitation that aren't on its row: the hidden details and the
-- chosen friends. Called right after it is posted or edited.
CREATE FUNCTION public.set_invitation_extras(p_id uuid, p_details text, p_people uuid[])
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_inv public.invitations;
  v_old text;
  v_new text := NULLIF(btrim(p_details), '');
BEGIN
  IF v_uid IS NULL OR NOT public.can_manage_invitation(p_id, v_uid) THEN
    RAISE EXCEPTION 'you can''t edit this invitation';
  END IF;
  SELECT * INTO v_inv FROM public.invitations WHERE id = p_id FOR UPDATE;

  SELECT body INTO v_old FROM public.invitation_details WHERE invitation_id = p_id;
  IF v_new IS DISTINCT FROM v_old THEN
    IF v_new IS NULL THEN
      DELETE FROM public.invitation_details WHERE invitation_id = p_id;
    ELSE
      INSERT INTO public.invitation_details VALUES (p_id, v_new)
      ON CONFLICT (invitation_id) DO UPDATE SET body = EXCLUDED.body;
    END IF;
    PERFORM public._invitation_note_change(p_id, v_uid,
      jsonb_build_object('details', jsonb_build_object('from', v_old, 'to', v_new)));
  END IF;

  IF NOT ('people' = ANY (v_inv.audiences)) THEN
    DELETE FROM public.invitation_invitees WHERE invitation_id = p_id;
    RETURN;
  END IF;
  IF COALESCE(cardinality(p_people), 0) NOT BETWEEN 1 AND 500 OR EXISTS (
    SELECT 1 FROM unnest(p_people) u(id) WHERE u.id IS NULL OR NOT public._are_friends(v_inv.host_user_id, u.id)
  ) THEN
    RAISE EXCEPTION 'pick from your friends';
  END IF;
  DELETE FROM public.invitation_invitees WHERE invitation_id = p_id AND NOT (user_id = ANY (p_people));
  INSERT INTO public.invitation_invitees SELECT DISTINCT p_id, u.id FROM unnest(p_people) u(id)
  ON CONFLICT DO NOTHING;
  INSERT INTO public.invitation_activity_notices (invitation_id, user_id, actor_id, kind)
  SELECT p_id, v.user_id, v_inv.host_user_id, 'new' FROM public.invitation_invitees v
  WHERE v.invitation_id = p_id
    AND NOT EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = v.user_id AND p.notify_new_invitations = false)
    AND NOT EXISTS (SELECT 1 FROM public.invitation_attendees a WHERE a.invitation_id = p_id AND a.user_id = v.user_id)
    AND NOT EXISTS (SELECT 1 FROM public.invitation_activity_notices n
                    WHERE n.invitation_id = p_id AND n.user_id = v.user_id AND n.kind = 'new');
END $$;

-- Joining -------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.join_invitation(p_invitation_id uuid, p_activity_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_capacity int;
  v_host uuid;
  v_count int;
  v_mode text;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'not authenticated';
  END IF;
  IF NOT public.can_view_invitation(p_invitation_id, v_uid) THEN
    RAISE EXCEPTION 'invitation not found';
  END IF;
  IF p_activity_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.activities WHERE id = p_activity_id AND user_id = v_uid
  ) THEN
    RAISE EXCEPTION 'not your activity';
  END IF;

  SELECT capacity, host_user_id, join_mode INTO v_capacity, v_host, v_mode FROM public.invitations
  WHERE id = p_invitation_id AND archived_at IS NULL
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'invitation is no longer available';
  END IF;

  IF EXISTS (SELECT 1 FROM public.invitation_attendees
             WHERE invitation_id = p_invitation_id AND user_id = v_uid) THEN
    UPDATE public.invitation_attendees SET activity_id = p_activity_id
    WHERE invitation_id = p_invitation_id AND user_id = v_uid;
    RETURN;
  END IF;

  -- By approval: accepted people already have a row above.
  IF v_mode = 'approval' AND NOT public.can_manage_invitation(p_invitation_id, v_uid) THEN
    RAISE EXCEPTION 'the host approves who joins';
  END IF;

  -- Spots are for the people invited, not the person who posted it.
  IF v_capacity IS NOT NULL AND v_uid <> v_host THEN
    SELECT count(*) INTO v_count FROM public.invitation_attendees
    WHERE invitation_id = p_invitation_id AND user_id <> v_host;
    IF v_count >= v_capacity THEN
      RAISE EXCEPTION 'invitation is full';
    END IF;
  END IF;

  INSERT INTO public.invitation_attendees (invitation_id, user_id, activity_id)
  VALUES (p_invitation_id, v_uid, p_activity_id);
  DELETE FROM public.invitation_requests WHERE invitation_id = p_invitation_id AND user_id = v_uid;
END;
$function$;

CREATE OR REPLACE FUNCTION public.notify_invitation_attendance()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_row public.invitation_attendees;
  v_host uuid;
  v_kind text;
  v_opposite text;
  v_cancelled int;
BEGIN
  IF TG_OP = 'INSERT' THEN
    v_row := NEW; v_kind := 'joined'; v_opposite := 'left';
    -- Joining clears the joiner's own "new invitation" notice.
    UPDATE public.invitation_activity_notices
    SET dismissed_at = now()
    WHERE invitation_id = NEW.invitation_id AND user_id = NEW.user_id
      AND kind = 'new' AND dismissed_at IS NULL;
  ELSE
    v_row := OLD; v_kind := 'left'; v_opposite := 'joined';
  END IF;

  -- The invitation may already be gone (cascade delete) → nothing to notify.
  SELECT host_user_id INTO v_host FROM public.invitations WHERE id = v_row.invitation_id;
  -- Someone the host let in: the host already knows.
  IF v_host IS NULL OR v_host = v_row.user_id
     OR (TG_OP = 'INSERT' AND auth.uid() IS DISTINCT FROM NEW.user_id) THEN
    RETURN NULL;
  END IF;

  -- A pending opposite notice from the same person cancels out.
  DELETE FROM public.invitation_activity_notices
  WHERE invitation_id = v_row.invitation_id AND user_id = v_host
    AND actor_id = v_row.user_id AND kind = v_opposite AND dismissed_at IS NULL;
  GET DIAGNOSTICS v_cancelled = ROW_COUNT;
  IF v_cancelled > 0 THEN
    RETURN NULL;
  END IF;

  INSERT INTO public.invitation_activity_notices (invitation_id, user_id, actor_id, kind)
  VALUES (v_row.invitation_id, v_host, v_row.user_id, v_kind);
  RETURN NULL;
END;
$function$;

-- Ask to join, or (p_ask = false) take the question back.
CREATE FUNCTION public.ask_to_join_invitation(p_id uuid, p_ask boolean)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_host uuid;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'not authenticated'; END IF;
  IF NOT p_ask THEN
    DELETE FROM public.invitation_requests WHERE invitation_id = p_id AND user_id = v_uid AND status = 'pending';
    DELETE FROM public.invitation_activity_notices
    WHERE invitation_id = p_id AND actor_id = v_uid AND kind = 'requested' AND dismissed_at IS NULL;
    RETURN;
  END IF;
  IF NOT public.can_view_invitation(p_id, v_uid) THEN RAISE EXCEPTION 'invitation not found'; END IF;
  SELECT host_user_id INTO v_host FROM public.invitations
  WHERE id = p_id AND archived_at IS NULL AND join_mode = 'approval';
  IF v_host IS NULL THEN RAISE EXCEPTION 'you can join this one without asking'; END IF;
  IF EXISTS (SELECT 1 FROM public.invitation_attendees WHERE invitation_id = p_id AND user_id = v_uid) THEN RETURN; END IF;
  INSERT INTO public.invitation_requests (invitation_id, user_id) VALUES (p_id, v_uid) ON CONFLICT DO NOTHING;
  IF NOT FOUND THEN RETURN; END IF;  -- already asked, or declined
  UPDATE public.invitation_activity_notices SET dismissed_at = now()
  WHERE invitation_id = p_id AND user_id = v_uid AND kind = 'new' AND dismissed_at IS NULL;
  INSERT INTO public.invitation_activity_notices (invitation_id, user_id, actor_id, kind)
  VALUES (p_id, v_host, v_uid, 'requested');
END $$;

-- Accepting makes them someone who is going (which shows them the details);
-- they add it to their own calendar themselves.
CREATE FUNCTION public.answer_invitation_request(p_id uuid, p_user uuid, p_accept boolean)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_inv public.invitations;
BEGIN
  IF v_uid IS NULL OR NOT public.can_manage_invitation(p_id, v_uid) THEN
    RAISE EXCEPTION 'you can''t answer this';
  END IF;
  SELECT * INTO v_inv FROM public.invitations WHERE id = p_id AND archived_at IS NULL FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'invitation is no longer available'; END IF;
  -- Someone declined can still be accepted later.
  PERFORM 1 FROM public.invitation_requests WHERE invitation_id = p_id AND user_id = p_user
    AND (p_accept OR status = 'pending') FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'they aren''t asking anymore'; END IF;
  IF p_accept THEN
    IF v_inv.capacity IS NOT NULL AND (SELECT count(*) FROM public.invitation_attendees
         WHERE invitation_id = p_id AND user_id <> v_inv.host_user_id) >= v_inv.capacity THEN
      RAISE EXCEPTION 'invitation is full';
    END IF;
    INSERT INTO public.invitation_attendees (invitation_id, user_id) VALUES (p_id, p_user) ON CONFLICT DO NOTHING;
    DELETE FROM public.invitation_requests WHERE invitation_id = p_id AND user_id = p_user;
  ELSE
    UPDATE public.invitation_requests SET status = 'declined' WHERE invitation_id = p_id AND user_id = p_user;
  END IF;
  UPDATE public.invitation_activity_notices SET dismissed_at = now()
  WHERE invitation_id = p_id AND actor_id = p_user AND kind = 'requested' AND dismissed_at IS NULL;
  INSERT INTO public.invitation_activity_notices (invitation_id, user_id, actor_id, kind)
  VALUES (p_id, p_user, v_uid, CASE WHEN p_accept THEN 'accepted' ELSE 'declined' END);
END $$;

CREATE FUNCTION public.get_invitation_requests(p_id uuid)
RETURNS TABLE (user_id uuid, name text, status text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT r.user_id, COALESCE(p.display_name, '@' || p.username, 'Someone'), r.status
  FROM public.invitation_requests r LEFT JOIN public.profiles p ON p.id = r.user_id
  WHERE r.invitation_id = p_id AND public.can_manage_invitation(p_id, auth.uid())
  ORDER BY r.status DESC, r.created_at;
$$;

-- Messages ------------------------------------------------------------------
-- Which chats of an invitation someone may use. p_thread NULL = everyone going.
-- A host may only write to people who are involved, not to any user at all.
CREATE FUNCTION public._invitation_chat_allowed(p_id uuid, p_thread uuid, p_user uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT p_user IS NOT NULL AND CASE
    WHEN p_thread IS NULL THEN
      public.can_manage_invitation(p_id, p_user)
      OR EXISTS (SELECT 1 FROM public.invitation_attendees a WHERE a.invitation_id = p_id AND a.user_id = p_user)
    WHEN p_thread = p_user THEN
      public.can_view_invitation(p_id, p_user) AND NOT public.can_manage_invitation(p_id, p_user)
    ELSE public.can_manage_invitation(p_id, p_user) AND (
      EXISTS (SELECT 1 FROM public.invitation_attendees a WHERE a.invitation_id = p_id AND a.user_id = p_thread)
      OR EXISTS (SELECT 1 FROM public.invitation_requests r WHERE r.invitation_id = p_id AND r.user_id = p_thread)
      OR EXISTS (SELECT 1 FROM public.invitation_messages m WHERE m.invitation_id = p_id AND m.thread_user_id = p_thread))
  END;
$$;
REVOKE ALL ON FUNCTION public._invitation_chat_allowed(uuid, uuid, uuid) FROM PUBLIC, anon, authenticated;

CREATE FUNCTION public.send_invitation_message(p_id uuid, p_thread uuid, p_body text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_host uuid;
BEGIN
  SELECT host_user_id INTO v_host FROM public.invitations WHERE id = p_id AND archived_at IS NULL;
  IF v_host IS NULL OR NOT public._invitation_chat_allowed(p_id, p_thread, v_uid) THEN
    RAISE EXCEPTION 'you can''t write here';
  END IF;
  IF (SELECT count(*) FROM public.invitation_messages
      WHERE sender_id = v_uid AND created_at > now() - interval '1 minute') >= 20 THEN
    RAISE EXCEPTION 'that''s a lot of messages, wait a minute';
  END IF;
  INSERT INTO public.invitation_messages (invitation_id, thread_user_id, sender_id, body)
  VALUES (p_id, p_thread, v_uid, btrim(p_body));

  INSERT INTO public.invitation_activity_notices (invitation_id, user_id, actor_id, kind, thread_user_id)
  SELECT p_id, x.uid, v_uid, 'message', p_thread FROM (
    SELECT a.user_id AS uid FROM public.invitation_attendees a WHERE p_thread IS NULL AND a.invitation_id = p_id
    UNION SELECT v_host WHERE p_thread IS NULL OR p_thread = v_uid
    UNION SELECT p_thread WHERE p_thread <> v_uid
  ) x WHERE x.uid <> v_uid
  ON CONFLICT (invitation_id, user_id, COALESCE(thread_user_id, '00000000-0000-0000-0000-000000000000'::uuid))
    WHERE kind = 'message' AND dismissed_at IS NULL
  DO UPDATE SET actor_id = EXCLUDED.actor_id, created_at = now();
END $$;

-- The newest 200, oldest first. Reading a chat clears its notice.
CREATE FUNCTION public.read_invitation_messages(p_id uuid, p_thread uuid)
RETURNS TABLE (id uuid, sender_id uuid, sender_name text, body text, created_at timestamptz)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT public._invitation_chat_allowed(p_id, p_thread, auth.uid()) THEN RETURN; END IF;
  UPDATE public.invitation_activity_notices n SET dismissed_at = now()
  WHERE n.invitation_id = p_id AND n.user_id = auth.uid() AND n.kind = 'message'
    AND n.dismissed_at IS NULL AND n.thread_user_id IS NOT DISTINCT FROM p_thread;
  RETURN QUERY SELECT * FROM (
    SELECT m.id, m.sender_id, COALESCE(p.display_name, '@' || p.username, 'Someone'), m.body, m.created_at
    FROM public.invitation_messages m LEFT JOIN public.profiles p ON p.id = m.sender_id
    WHERE m.invitation_id = p_id AND m.thread_user_id IS NOT DISTINCT FROM p_thread
    ORDER BY m.created_at DESC LIMIT 200) t ORDER BY 5;
END $$;

-- The caller's chats on an invitation that have messages. thread_user_id NULL =
-- everyone going; a host gets one per person who wrote.
CREATE FUNCTION public.get_invitation_chats(p_id uuid)
RETURNS TABLE (thread_user_id uuid, name text, unread boolean)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT t.tid, COALESCE(p.display_name, '@' || p.username, 'Someone'),
    EXISTS (SELECT 1 FROM public.invitation_activity_notices n
            WHERE n.invitation_id = p_id AND n.user_id = auth.uid() AND n.kind = 'message'
              AND n.dismissed_at IS NULL AND n.thread_user_id IS NOT DISTINCT FROM t.tid)
  FROM (SELECT m.thread_user_id AS tid, max(m.created_at) AS last
        FROM public.invitation_messages m WHERE m.invitation_id = p_id GROUP BY 1) t
  LEFT JOIN public.profiles p ON p.id = t.tid
  WHERE public._invitation_chat_allowed(p_id, t.tid, auth.uid())
  ORDER BY t.last DESC;
$$;

DROP FUNCTION public.get_invitation_activity_notices();
CREATE OR REPLACE FUNCTION public.get_invitation_activity_notices()
 RETURNS TABLE(id uuid, invitation_id uuid, kind text, created_at timestamp with time zone, invitation_name text, start_date date, location_name text, actor_label text, attendee_count integer, capacity integer, cancelled boolean, first_time text, time_zone text, to_group boolean)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT n.id, n.invitation_id, n.kind, n.created_at,
         i.name, i.start_date, i.location_name,
         CASE
           WHEN n.kind IN ('new', 'accepted', 'declined') AND c.name IS NOT NULL THEN c.name
           ELSE COALESCE(p.display_name, '@' || p.username, 'Someone')
         END,
         (SELECT count(*)::int FROM public.invitation_attendees x WHERE x.invitation_id = i.id AND x.user_id <> i.host_user_id),
         i.capacity,
         i.archived_at IS NOT NULL,
         i.scheduled_times[1], i.time_zone, n.thread_user_id IS NULL
  FROM public.invitation_activity_notices n
  JOIN public.invitations i ON i.id = n.invitation_id
  LEFT JOIN public.profiles p ON p.id = n.actor_id
  LEFT JOIN public.communities c ON c.id = i.host_community_id
  WHERE n.user_id = auth.uid()
    AND n.dismissed_at IS NULL
    AND (n.kind <> 'new'
         OR (i.archived_at IS NULL AND public.can_view_invitation(i.id, auth.uid())))
  ORDER BY n.created_at DESC
  LIMIT 100;
$function$;

CREATE OR REPLACE FUNCTION push_private.on_social()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'push_private'
AS $function$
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
    PERFORM push_private.enqueue(NEW.user_id, CASE WHEN NEW.kind = 'message' THEN 'messages' ELSE 'social' END,
      coalesce(v_name, 'Invitation'),
      CASE NEW.kind
        WHEN 'accepted' THEN 'You''re in. Add it to your calendar'
        WHEN 'declined' THEN 'Your request wasn''t accepted'
        ELSE push_private.person(NEW.actor_id) || CASE NEW.kind WHEN 'new' THEN ' invited you'
          WHEN 'joined' THEN ' is coming' WHEN 'requested' THEN ' asked to join'
          WHEN 'message' THEN ' sent a message' ELSE ' can''t make it' END
      END,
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
END $function$;

DROP FUNCTION IF EXISTS public.get_available_invitations(double precision, double precision);
CREATE FUNCTION public.get_available_invitations(
  p_lat double precision DEFAULT NULL,
  p_lng double precision DEFAULT NULL
)
RETURNS TABLE (
  id uuid,
  host_user_id uuid,
  host_name text,
  host_community_id uuid,
  host_community_name text,
  name text,
  notes text,
  rhythm jsonb,
  start_date date,
  end_date date,
  scheduled_times text[],
  scheduled_end_times text[],
  default_skill_tags text[],
  location_name text,
  latitude double precision,
  longitude double precision,
  audiences text[],
  audience_community_ids uuid[],
  audience_community_names text[],
  radius_km numeric,
  skill_level text,
  capacity int,
  attendee_count int,
  i_am_going boolean,
  my_activity_id uuid,
  can_manage boolean,
  distance_km double precision,
  created_at timestamptz,
  guest_count int,
  min_level smallint,
  min_level_skill text,
  adventure_id uuid,
  location_kind text,
  details text,
  join_mode text,
  my_request text,
  request_count int,
  time_zone text,
  invited_ids uuid[]
)
LANGUAGE sql
SECURITY DEFINER
STABLE
SET search_path = public
AS $$
  WITH base AS (
    SELECT i.*,
      CASE
        WHEN p_lat IS NULL OR p_lng IS NULL OR i.latitude IS NULL OR i.longitude IS NULL
          THEN NULL
        ELSE 6371.0 * 2 * asin(sqrt(
          power(sin(radians(i.latitude - p_lat) / 2), 2)
          + cos(radians(p_lat)) * cos(radians(i.latitude))
            * power(sin(radians(i.longitude - p_lng) / 2), 2)
        ))
      END AS dist,
      public.can_manage_invitation(i.id, auth.uid()) AS mgr,
      public._invitation_audience_grants(i.host_user_id, i.audiences, i.audience_community_ids, auth.uid())
        OR public._invitation_invited(i.id, i.host_user_id, i.audiences, auth.uid()) AS granted,
      a.user_id IS NOT NULL AS going,
      a.activity_id AS my_act
    FROM public.invitations i
    LEFT JOIN public.invitation_attendees a
      ON a.invitation_id = i.id AND a.user_id = auth.uid()
    WHERE i.archived_at IS NULL
      AND auth.uid() IS NOT NULL
      AND public.can_view_invitation(i.id, auth.uid())
      AND COALESCE(i.end_date, CASE WHEN i.rhythm->>'type' = 'single' THEN i.start_date END,
                   'infinity'::date) >= (now() AT TIME ZONE 'utc')::date - 1
  )
  SELECT
    b.id, b.host_user_id,
    COALESCE(p.display_name, p.username) AS host_name,
    b.host_community_id, hc.name AS host_community_name,
    b.name, b.notes, b.rhythm, b.start_date, b.end_date,
    b.scheduled_times, b.scheduled_end_times, b.default_skill_tags,
    b.location_name,
    CASE WHEN b.location_kind = 'public' OR b.mgr THEN b.latitude END,
    CASE WHEN b.location_kind = 'public' OR b.mgr THEN b.longitude END,
    b.audiences,
    vis.ids, vis.names,
    b.radius_km, b.skill_level, b.capacity,
    (SELECT count(*)::int FROM public.invitation_attendees x WHERE x.invitation_id = b.id),
    b.going, b.my_act, b.mgr, b.dist, b.created_at,
    (SELECT count(*)::int FROM public.invitation_attendees x
      WHERE x.invitation_id = b.id AND x.user_id <> b.host_user_id),
    b.min_level, b.min_level_skill, b.adventure_id, b.location_kind,
    CASE WHEN b.going OR b.mgr THEN
      (SELECT d.body FROM public.invitation_details d WHERE d.invitation_id = b.id) END,
    b.join_mode,
    (SELECT r.status FROM public.invitation_requests r WHERE r.invitation_id = b.id AND r.user_id = auth.uid()),
    CASE WHEN b.mgr THEN
      (SELECT count(*)::int FROM public.invitation_requests r WHERE r.invitation_id = b.id AND r.status = 'pending')
    ELSE 0 END,
    b.time_zone,
    CASE WHEN b.mgr THEN
      ARRAY(SELECT v.user_id FROM public.invitation_invitees v WHERE v.invitation_id = b.id)
    ELSE '{}'::uuid[] END
  FROM base b
  LEFT JOIN public.profiles p ON p.id = b.host_user_id
  LEFT JOIN public.communities hc ON hc.id = b.host_community_id
  -- Targeted communities the viewer may know about (member, public, or manager).
  CROSS JOIN LATERAL (
    SELECT COALESCE(array_agg(c.id ORDER BY u.n), '{}'::uuid[]) AS ids,
           COALESCE(array_agg(c.name ORDER BY u.n), '{}'::text[]) AS names
    FROM unnest(b.audience_community_ids) WITH ORDINALITY AS u(cid, n)
    JOIN public.communities c ON c.id = u.cid
    WHERE b.mgr
       OR c.visibility = 'public'
       OR public.is_community_member(c.id, auth.uid())
  ) vis
  WHERE NOT ('nearby' = ANY (b.audiences))
     OR b.granted
     OR b.host_user_id = auth.uid()
     OR b.mgr
     OR b.going
     OR (b.dist IS NOT NULL AND b.dist <= b.radius_km::double precision)
  ORDER BY b.start_date, b.created_at;
$$;
REVOKE ALL ON FUNCTION public.get_available_invitations(double precision, double precision) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.get_available_invitations(double precision, double precision) TO authenticated;

DO $$ DECLARE f text; BEGIN
  FOREACH f IN ARRAY ARRAY[
    'set_invitation_extras(uuid, text, uuid[])', 'ask_to_join_invitation(uuid, boolean)',
    'answer_invitation_request(uuid, uuid, boolean)', 'get_invitation_requests(uuid)',
    'send_invitation_message(uuid, uuid, text)', 'read_invitation_messages(uuid, uuid)',
    'get_invitation_chats(uuid)', 'get_invitation_activity_notices()'
  ] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION public.%s FROM PUBLIC, anon', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION public.%s TO authenticated', f);
  END LOOP;
END $$;

-- Older helpers were callable while signed out; the fan-out one lists a person's
-- friends, so only the triggers may use it.
REVOKE ALL ON FUNCTION public._invitation_fanout(uuid, text[], uuid[]) FROM PUBLIC, anon, authenticated;
DO $$ DECLARE f regprocedure; BEGIN
  FOR f IN SELECT p.oid::regprocedure FROM pg_proc p
    WHERE p.pronamespace = 'public'::regnamespace AND p.prorettype <> 'trigger'::regtype
      AND (p.proname IN ('_are_friends', '_invitation_audience_grants', 'join_invitation', 'can_view_invitation',
        'can_manage_invitation', 'get_invitation_attendees', 'get_my_invitation_communities', 'get_invitation_host_labels'))
  LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO authenticated', f);
  END LOOP;
END $$;

NOTIFY pgrst, 'reload schema';
