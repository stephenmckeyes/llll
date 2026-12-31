-- Links to send to someone who isn't on Mission (or is): yourself, a mission, an activity, an
-- invitation or an adventure. Anyone with the link sees a page that says only what's meant to be
-- seen; signing up or saying yes through it makes you friends. A link works for 30 days.
CREATE TABLE IF NOT EXISTS public.share_links (
  code text PRIMARY KEY CHECK (code ~ '^[a-z0-9]{12}$'),
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES public.profiles(id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('friend', 'mission', 'activity', 'invitation', 'adventure')),
  ref_id uuid,
  expires_at timestamptz NOT NULL DEFAULT now() + interval '30 days'
    CHECK (expires_at < now() + interval '31 days'),
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK ((kind = 'friend') = (ref_id IS NULL)),
  UNIQUE NULLS NOT DISTINCT (user_id, kind, ref_id)
);
ALTER TABLE public.share_links ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS share_links_own ON public.share_links;
CREATE POLICY share_links_own ON public.share_links FOR ALL TO authenticated
  USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());
REVOKE ALL ON public.share_links FROM anon, public;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.share_links TO authenticated;

-- Who came in through your link, until you've seen it (Notifications).
CREATE TABLE IF NOT EXISTS public.share_link_joins (
  inviter_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  friend_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (inviter_id, friend_id)
);
ALTER TABLE public.share_link_joins ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS share_link_joins_read ON public.share_link_joins;
CREATE POLICY share_link_joins_read ON public.share_link_joins FOR SELECT TO authenticated USING (inviter_id = auth.uid());
DROP POLICY IF EXISTS share_link_joins_clear ON public.share_link_joins;
CREATE POLICY share_link_joins_clear ON public.share_link_joins FOR DELETE TO authenticated USING (inviter_id = auth.uid());
REVOKE ALL ON public.share_link_joins FROM anon, authenticated, public;
GRANT SELECT, DELETE ON public.share_link_joins TO authenticated;

-- What the page behind a link shows. Never the exact place of a private or online invitation,
-- never an activity's place or notes, never where someone started. NULL = no such link any more.
-- Whoever made the link must still own what it points to.
CREATE OR REPLACE FUNCTION public.get_share_link(p_code text)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  l public.share_links;
  v_from jsonb;
  v_it jsonb;
  v_me uuid := auth.uid();
BEGIN
  SELECT * INTO l FROM public.share_links WHERE code = p_code AND expires_at > now();
  IF NOT FOUND THEN RETURN NULL; END IF;
  SELECT jsonb_build_object('name', coalesce(nullif(btrim(p.display_name), ''), '@' || p.username, 'A friend'),
                            'timezone', coalesce(p.timezone, 'UTC'))
    INTO v_from FROM public.profiles p WHERE p.id = l.user_id;

  IF l.kind = 'mission' THEN
    SELECT jsonb_build_object('name', m.name, 'date', m.target_date, 'adventure_id', m.adventure_id,
      'kind', m.plan->>'kind', 'size', m.plan->'size', 'unit', m.plan->>'unit',
      'week', (SELECT coalesce(jsonb_agg(jsonb_build_object('name', a.name, 'rhythm', a.rhythm) ORDER BY a.created_at, a.id), '[]'::jsonb)
               FROM public.activities a WHERE a.mission_id = m.id AND a.user_id = m.user_id
                 AND a.archived_at IS NULL AND a.rhythm->>'type' <> 'single'))
      INTO v_it FROM public.missions m WHERE m.id = l.ref_id AND m.user_id = l.user_id AND m.archived_at IS NULL;
  ELSIF l.kind = 'activity' THEN
    SELECT jsonb_build_object('name', a.name, 'rhythm', a.rhythm, 'times', to_jsonb(a.scheduled_times),
      'date', a.start_date, 'end_date', a.end_date)
      INTO v_it FROM public.activities a WHERE a.id = l.ref_id AND a.user_id = l.user_id AND a.archived_at IS NULL;
  ELSIF l.kind = 'invitation' THEN
    SELECT jsonb_build_object('name', i.name, 'notes', i.notes, 'rhythm', i.rhythm, 'times', to_jsonb(i.scheduled_times),
      'end_times', to_jsonb(i.scheduled_end_times), 'date', i.start_date, 'end_date', i.end_date,
      'place', i.location_name, 'place_kind', i.location_kind,
      'lat', CASE WHEN i.location_kind = 'public' THEN i.latitude END,
      'lng', CASE WHEN i.location_kind = 'public' THEN i.longitude END,
      'timezone', i.time_zone, 'adventure_id', i.adventure_id)
      INTO v_it FROM public.invitations i
      WHERE i.id = l.ref_id AND i.archived_at IS NULL AND public.can_manage_invitation(i.id, l.user_id);
  ELSIF l.kind = 'adventure' THEN
    SELECT jsonb_build_object('name', a.name, 'adventure_id', a.id)
      INTO v_it FROM public.adventures a WHERE a.id = l.ref_id AND a.status = 'approved';
  ELSE
    v_it := '{}'::jsonb;
  END IF;
  IF v_it IS NULL THEN RETURN NULL; END IF;

  RETURN jsonb_build_object('kind', l.kind, 'from', v_from, 'it', v_it,
    'mine', v_me IS NOT NULL AND v_me = l.user_id,
    'friends', v_me IS NOT NULL AND public._are_friends(v_me, l.user_id),
    'adventure', (SELECT jsonb_build_object('name', a.name, 'place', a.location_label, 'category', a.category,
        'distance_km', a.distance_km, 'climb_m', a.elevation_gain_m, 'minutes', a.est_duration_minutes, 'about', a.description)
      FROM public.adventures a WHERE a.id = (v_it->>'adventure_id')::uuid AND a.status = 'approved'));
END $$;
REVOKE ALL ON FUNCTION public.get_share_link(text) FROM public;
GRANT EXECUTE ON FUNCTION public.get_share_link(text) TO anon, authenticated;

-- Saying yes: you're friends with whoever sent it, and what the link was about is shared with you.
CREATE OR REPLACE FUNCTION public.accept_share_link(p_code text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  l public.share_links;
  f public.friendships;
  v_me uuid := auth.uid();
  v_goal text;
  v_adventure uuid;
BEGIN
  IF v_me IS NULL THEN RETURN NULL; END IF;
  SELECT * INTO l FROM public.share_links WHERE code = p_code AND expires_at > now();
  IF NOT FOUND OR l.user_id = v_me THEN RETURN NULL; END IF;

  SELECT * INTO f FROM public.friendships
    WHERE (requester_id = l.user_id AND addressee_id = v_me) OR (requester_id = v_me AND addressee_id = l.user_id)
    ORDER BY (status = 'accepted') DESC LIMIT 1;
  IF f.id IS NULL THEN
    INSERT INTO public.friendships (requester_id, addressee_id, status, responded_at)
      VALUES (l.user_id, v_me, 'accepted', now()) ON CONFLICT DO NOTHING;
    INSERT INTO public.share_link_joins (inviter_id, friend_id) VALUES (l.user_id, v_me) ON CONFLICT DO NOTHING;
  ELSIF f.status <> 'accepted' THEN
    -- They turned you down before: a link someone passed on doesn't undo that.
    IF f.status = 'declined' AND f.addressee_id = l.user_id THEN RETURN NULL; END IF;
    UPDATE public.friendships SET status = 'accepted', responded_at = now() WHERE id = f.id;
    INSERT INTO public.share_link_joins (inviter_id, friend_id) VALUES (l.user_id, v_me) ON CONFLICT DO NOTHING;
  END IF;

  IF l.kind IN ('activity', 'mission') THEN
    INSERT INTO public.activity_shares (activity_id, owner_id, shared_with_id, share_progress)
      SELECT a.id, l.user_id, v_me, true FROM public.activities a
      WHERE a.user_id = l.user_id AND a.archived_at IS NULL
        AND ((l.kind = 'activity' AND a.id = l.ref_id) OR (l.kind = 'mission' AND a.mission_id = l.ref_id))
      ON CONFLICT DO NOTHING;
  END IF;
  IF l.kind = 'invitation' THEN
    INSERT INTO public.invitation_invitees (invitation_id, user_id)
      SELECT i.id, v_me FROM public.invitations i
      WHERE i.id = l.ref_id AND i.archived_at IS NULL AND 'people' = ANY (i.audiences)
        AND public.can_manage_invitation(i.id, l.user_id)
      ON CONFLICT DO NOTHING;
  ELSIF l.kind = 'mission' THEN
    SELECT m.name, m.adventure_id INTO v_goal, v_adventure FROM public.missions m
      WHERE m.id = l.ref_id AND m.user_id = l.user_id AND m.archived_at IS NULL;
  ELSIF l.kind = 'adventure' THEN
    v_adventure := l.ref_id;
  END IF;
  RETURN jsonb_build_object('kind', l.kind, 'ref_id', l.ref_id, 'from_id', l.user_id, 'goal', v_goal, 'adventure_id', v_adventure);
END $$;
REVOKE ALL ON FUNCTION public.accept_share_link(text) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.accept_share_link(text) TO authenticated;

-- A push for "they're here", like a friend request gets.
CREATE OR REPLACE FUNCTION push_private.on_link_join() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, push_private AS $$
BEGIN
  PERFORM push_private.enqueue(NEW.inviter_id, 'social', push_private.person(NEW.friend_id),
    'Joined from your link. You''re friends now', '/notifications', 'lj:' || NEW.inviter_id || ':' || NEW.friend_id);
  RETURN NULL;
EXCEPTION WHEN OTHERS THEN
  RETURN NULL;
END $$;
REVOKE ALL ON FUNCTION push_private.on_link_join() FROM public, anon, authenticated;
DROP TRIGGER IF EXISTS push_on_link_join ON public.share_link_joins;
CREATE TRIGGER push_on_link_join AFTER INSERT ON public.share_link_joins
  FOR EACH ROW EXECUTE FUNCTION push_private.on_link_join();

NOTIFY pgrst, 'reload schema';
