-- ---------------------------------------------------------------------------
-- 0090_invitation_multiple_audiences.sql — an invitation can target SEVERAL
-- audiences at once (e.g. your friends + two of your communities).
--
--   audiences              text[]  subset of friends | community | nearby | public
--   audience_community_ids uuid[]  the communities when 'community' is chosen
--
-- The legacy single columns (audience, audience_community_id) are kept and
-- derived from the arrays by a BEFORE trigger (primary audience + first
-- community), so older readers still get a sensible value.
--
-- Visibility = the UNION of the audiences. 'nearby' is still a location-gated
-- discovery filter: get_available_invitations only applies the distance gate
-- when no other audience already lets the viewer see it.
--
-- Notifications (0088): the 'new' fan-out covers every audience, and editing
-- an invitation to ADD an audience now notifies the newly added people (who
-- aren't already attending or notified).
--
-- Community names in the listing are only returned for communities the viewer
-- belongs to (or that are public), so a friend-audience viewer doesn't learn
-- the name of a private group it was also posted to.
-- ---------------------------------------------------------------------------

ALTER TABLE public.invitations
  ADD COLUMN IF NOT EXISTS audiences text[] NOT NULL DEFAULT '{}'::text[],
  ADD COLUMN IF NOT EXISTS audience_community_ids uuid[] NOT NULL DEFAULT '{}'::uuid[];

UPDATE public.invitations
SET audiences = ARRAY[audience],
    audience_community_ids = CASE
      WHEN audience = 'community' AND audience_community_id IS NOT NULL
        THEN ARRAY[audience_community_id] ELSE '{}'::uuid[] END
WHERE cardinality(audiences) = 0;

-- ---- keep the legacy single columns in sync --------------------------------------

CREATE OR REPLACE FUNCTION public.sync_invitation_legacy_audience()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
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
    ELSE 'nearby' END;
  NEW.audience_community_id := NEW.audience_community_ids[1];
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS invitations_sync_legacy_audience ON public.invitations;
CREATE TRIGGER invitations_sync_legacy_audience
  BEFORE INSERT OR UPDATE ON public.invitations
  FOR EACH ROW EXECUTE FUNCTION public.sync_invitation_legacy_audience();

-- ---- constraints (array-based; replace the single-audience ones) -------------------

ALTER TABLE public.invitations
  DROP CONSTRAINT IF EXISTS invitations_community_audience,
  DROP CONSTRAINT IF EXISTS invitations_nearby_needs_coords,
  DROP CONSTRAINT IF EXISTS invitations_community_host_no_friends;

ALTER TABLE public.invitations
  DROP CONSTRAINT IF EXISTS invitations_audiences_valid,
  ADD CONSTRAINT invitations_audiences_valid CHECK (
    cardinality(audiences) >= 1
    AND audiences <@ ARRAY['friends', 'community', 'nearby', 'public']::text[]
  ),
  DROP CONSTRAINT IF EXISTS invitations_community_ids_match,
  ADD CONSTRAINT invitations_community_ids_match CHECK (
    ('community' = ANY (audiences)) = (cardinality(audience_community_ids) >= 1)
  ),
  DROP CONSTRAINT IF EXISTS invitations_nearby_coords,
  ADD CONSTRAINT invitations_nearby_coords CHECK (
    NOT ('nearby' = ANY (audiences))
    OR (latitude IS NOT NULL AND longitude IS NOT NULL AND radius_km IS NOT NULL)
  ),
  DROP CONSTRAINT IF EXISTS invitations_community_host_not_friends,
  ADD CONSTRAINT invitations_community_host_not_friends CHECK (
    host_community_id IS NULL OR NOT ('friends' = ANY (audiences))
  );

-- ---- visibility helpers ----------------------------------------------------------

-- Does a NON-location audience (public / friends / community) let p_user see it?
CREATE OR REPLACE FUNCTION public._invitation_audience_grants(
  p_host uuid, p_audiences text[], p_community_ids uuid[], p_user uuid
) RETURNS boolean
LANGUAGE sql
SECURITY DEFINER
STABLE
SET search_path = public
AS $$
  SELECT
    'public' = ANY (p_audiences)
    OR ('friends' = ANY (p_audiences) AND public._are_friends(p_host, p_user))
    OR ('community' = ANY (p_audiences) AND EXISTS (
          SELECT 1 FROM public.community_members m
          WHERE m.user_id = p_user AND m.community_id = ANY (p_community_ids)));
$$;
REVOKE ALL ON FUNCTION public._invitation_audience_grants(uuid, text[], uuid[], uuid) FROM public;
GRANT EXECUTE ON FUNCTION public._invitation_audience_grants(uuid, text[], uuid[], uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.can_view_invitation(p_invitation_id uuid, p_user uuid)
RETURNS boolean
LANGUAGE sql
SECURITY DEFINER
STABLE
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.invitations i
    WHERE i.id = p_invitation_id
      AND (
        i.host_user_id = p_user
        OR 'nearby' = ANY (i.audiences)
        OR public._invitation_audience_grants(i.host_user_id, i.audiences, i.audience_community_ids, p_user)
        OR (i.host_community_id IS NOT NULL
            AND public.has_community_permission(i.host_community_id, p_user, 'can_add_activities'))
        OR EXISTS (SELECT 1 FROM public.invitation_attendees a
                   WHERE a.invitation_id = i.id AND a.user_id = p_user)
      )
  );
$$;

-- Inline (not via can_view_invitation) so INSERT … RETURNING can see the new
-- row — same reason as 0085.
DROP POLICY IF EXISTS invitations_select ON public.invitations;
CREATE POLICY invitations_select ON public.invitations
  FOR SELECT USING (
    host_user_id = auth.uid()
    OR 'nearby' = ANY (audiences)
    OR public._invitation_audience_grants(host_user_id, audiences, audience_community_ids, auth.uid())
    OR (host_community_id IS NOT NULL
        AND public.has_community_permission(host_community_id, auth.uid(), 'can_add_activities'))
    OR EXISTS (SELECT 1 FROM public.invitation_attendees a
               WHERE a.invitation_id = invitations.id AND a.user_id = auth.uid())
  );

-- Every targeted community must be one the poster belongs to; a community-hosted
-- invitation may only target its own community.
DROP POLICY IF EXISTS invitations_insert ON public.invitations;
CREATE POLICY invitations_insert ON public.invitations
  FOR INSERT WITH CHECK (
    host_user_id = auth.uid()
    AND (host_community_id IS NULL
         OR public.has_community_permission(host_community_id, auth.uid(), 'can_add_activities'))
    AND NOT EXISTS (
      SELECT 1 FROM unnest(audience_community_ids) AS c(id)
      WHERE NOT public.is_community_member(c.id, auth.uid()))
    AND (host_community_id IS NULL
         OR audience_community_ids <@ ARRAY[host_community_id])
  );

DROP POLICY IF EXISTS invitations_update ON public.invitations;
CREATE POLICY invitations_update ON public.invitations
  FOR UPDATE
  USING (public.can_manage_invitation(id, auth.uid()))
  WITH CHECK (
    (host_community_id IS NULL
     OR public.has_community_permission(host_community_id, auth.uid(), 'can_add_activities')
     OR host_user_id = auth.uid())
    AND NOT EXISTS (
      SELECT 1 FROM unnest(audience_community_ids) AS c(id)
      WHERE NOT public.is_community_member(c.id, auth.uid()))
    AND (host_community_id IS NULL
         OR audience_community_ids <@ ARRAY[host_community_id])
  );

-- ---- listing ------------------------------------------------------------------------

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
  created_at timestamptz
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
      public._invitation_audience_grants(i.host_user_id, i.audiences, i.audience_community_ids, auth.uid()) AS granted,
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
    b.location_name, b.latitude, b.longitude,
    b.audiences,
    vis.ids, vis.names,
    b.radius_km, b.skill_level, b.capacity,
    (SELECT count(*)::int FROM public.invitation_attendees x WHERE x.invitation_id = b.id),
    b.going, b.my_act, b.mgr, b.dist, b.created_at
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
REVOKE ALL ON FUNCTION public.get_available_invitations(double precision, double precision) FROM public;
GRANT EXECUTE ON FUNCTION public.get_available_invitations(double precision, double precision) TO authenticated;

-- ---- notifications ------------------------------------------------------------------

-- Everyone a set of audiences reaches by membership (friends + community members),
-- excluding the host. public / nearby don't fan out.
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
  WHERE x.uid <> p_host;
$$;
REVOKE ALL ON FUNCTION public._invitation_fanout(uuid, text[], uuid[]) FROM public;

CREATE OR REPLACE FUNCTION public.notify_new_invitation()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.invitation_activity_notices (invitation_id, user_id, actor_id, kind)
  SELECT NEW.id, r.user_id, NEW.host_user_id, 'new'
  FROM public._invitation_fanout(NEW.host_user_id, NEW.audiences, NEW.audience_community_ids) r;
  RETURN NEW;
END;
$$;

-- Editing an invitation to reach MORE people notifies just the newly reached ones.
CREATE OR REPLACE FUNCTION public.notify_invitation_audience_added()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.archived_at IS NOT NULL THEN
    RETURN NULL;
  END IF;
  IF NEW.audiences IS NOT DISTINCT FROM OLD.audiences
     AND NEW.audience_community_ids IS NOT DISTINCT FROM OLD.audience_community_ids THEN
    RETURN NULL;
  END IF;

  INSERT INTO public.invitation_activity_notices (invitation_id, user_id, actor_id, kind)
  SELECT NEW.id, r.user_id, NEW.host_user_id, 'new'
  FROM public._invitation_fanout(NEW.host_user_id, NEW.audiences, NEW.audience_community_ids) r
  WHERE r.user_id NOT IN (
          SELECT o.user_id
          FROM public._invitation_fanout(OLD.host_user_id, OLD.audiences, OLD.audience_community_ids) o)
    AND NOT EXISTS (SELECT 1 FROM public.invitation_attendees a
                    WHERE a.invitation_id = NEW.id AND a.user_id = r.user_id)
    AND NOT EXISTS (SELECT 1 FROM public.invitation_activity_notices n
                    WHERE n.invitation_id = NEW.id AND n.user_id = r.user_id AND n.kind = 'new');
  RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS invitations_notify_audience_added ON public.invitations;
CREATE TRIGGER invitations_notify_audience_added
  AFTER UPDATE ON public.invitations
  FOR EACH ROW EXECUTE FUNCTION public.notify_invitation_audience_added();

NOTIFY pgrst, 'reload schema';
