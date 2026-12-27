-- ---------------------------------------------------------------------------
-- 0111_invitation_location_kinds.sql — where an invitation happens.
--
--   public  — a place on the map; must be pinned, so everyone gets Open in Maps
--   online  — a link or the name of a site / server; never on a map
--   private — written directions only; never on a map
--
-- The default is the cautious one: no map link. The app only ever shows a pin
-- for 'public'. Text goes up to 500 characters so meeting links fit.
-- ---------------------------------------------------------------------------

ALTER TABLE public.invitations
  ADD COLUMN IF NOT EXISTS location_kind text NOT NULL DEFAULT 'private'
    CHECK (location_kind IN ('public', 'online', 'private'));

-- A maintenance change, not an edit by the host: don't touch updated_at or notify.
ALTER TABLE public.invitations DISABLE TRIGGER USER;
UPDATE public.invitations SET location_kind = 'public'
  WHERE latitude IS NOT NULL AND longitude IS NOT NULL;
ALTER TABLE public.invitations ENABLE TRIGGER USER;

ALTER TABLE public.invitations
  ADD CONSTRAINT invitations_public_place_needs_pin CHECK (
    location_kind <> 'public' OR (latitude IS NOT NULL AND longitude IS NOT NULL)
  );

ALTER TABLE public.invitations DROP CONSTRAINT IF EXISTS invitations_location_name_check;
ALTER TABLE public.invitations
  ADD CONSTRAINT invitations_location_name_check CHECK (char_length(location_name) BETWEEN 1 AND 500);

-- Same as 0108, plus location_kind.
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
  location_kind text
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
    b.going, b.my_act, b.mgr, b.dist, b.created_at,
    (SELECT count(*)::int FROM public.invitation_attendees x
      WHERE x.invitation_id = b.id AND x.user_id <> b.host_user_id),
    b.min_level, b.min_level_skill, b.adventure_id, b.location_kind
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

NOTIFY pgrst, 'reload schema';
