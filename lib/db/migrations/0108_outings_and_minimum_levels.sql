-- 0108 — log an adventure as many times as you do it, and minimum levels on
-- invitations.
--
-- 1. adventure_completions becomes a log: one row per outing, each with its own
--    date, time, rating and review. adventure_reviews is copied in and no
--    longer read or written.
-- 2. Completing a linked calendar copy adds an outing for that day (once per
--    day); un-completing it takes back an outing nothing was added to.
-- 3. invitations.min_level + min_level_skill replace the four skill labels.
-- 4. The person who posted an invitation doesn't use up one of its spots
--    (they're now added to it automatically).

-- ---- 1. outings ---------------------------------------------------------------
ALTER TABLE public.adventure_completions
  ADD COLUMN IF NOT EXISTS id uuid NOT NULL DEFAULT gen_random_uuid(),
  ADD COLUMN IF NOT EXISTS rating smallint CHECK (rating BETWEEN 1 AND 5),
  ADD COLUMN IF NOT EXISTS review text CHECK (char_length(review) <= 2000),
  ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now();
ALTER TABLE public.adventure_completions DROP CONSTRAINT IF EXISTS adventure_completions_pkey;
ALTER TABLE public.adventure_completions ADD CONSTRAINT adventure_completions_pkey PRIMARY KEY (id);
CREATE INDEX IF NOT EXISTS adventure_completions_user_idx
  ON public.adventure_completions (user_id, adventure_id, completed_on);
CREATE INDEX IF NOT EXISTS adventure_completions_adventure_idx
  ON public.adventure_completions (adventure_id);

UPDATE public.adventure_completions c
   SET rating = r.rating, review = r.body, updated_at = r.updated_at
  FROM public.adventure_reviews r
 WHERE r.user_id = c.user_id AND r.adventure_id = c.adventure_id AND c.rating IS NULL;

DROP FUNCTION IF EXISTS public.get_adventure_reviews(uuid);
CREATE FUNCTION public.get_adventure_reviews(p_adventure_id uuid)
RETURNS TABLE (id uuid, user_id uuid, username text, display_name text, rating smallint,
               body text, completed_on date, updated_at timestamptz)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT c.id, c.user_id, p.username, p.display_name, c.rating, c.review, c.completed_on, c.updated_at
  FROM adventure_completions c
  JOIN adventures a ON a.id = c.adventure_id
  LEFT JOIN profiles p ON p.id = c.user_id
  WHERE c.adventure_id = p_adventure_id
    AND c.rating IS NOT NULL
    AND auth.uid() IS NOT NULL
    AND (a.status = 'approved' OR a.created_by = auth.uid() OR is_platform_admin())
  ORDER BY c.completed_on DESC, c.created_at DESC
  LIMIT 200;
$$;
REVOKE ALL ON FUNCTION public.get_adventure_reviews(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_adventure_reviews(uuid) TO authenticated;

-- One person counts once: their latest rating, however often they went.
CREATE OR REPLACE FUNCTION public.get_adventure_stats()
RETURNS TABLE (adventure_id uuid, avg_rating numeric, review_count integer,
               done_count integer)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  WITH latest AS (
    SELECT DISTINCT ON (c.adventure_id, c.user_id) c.adventure_id, c.rating
    FROM adventure_completions c
    WHERE c.rating IS NOT NULL
    ORDER BY c.adventure_id, c.user_id, c.completed_on DESC, c.created_at DESC
  )
  SELECT a.id,
         (SELECT round(avg(l.rating)::numeric, 1) FROM latest l WHERE l.adventure_id = a.id),
         (SELECT count(*)::int FROM latest l WHERE l.adventure_id = a.id),
         (SELECT count(DISTINCT c.user_id)::int FROM adventure_completions c WHERE c.adventure_id = a.id)
  FROM adventures a
  WHERE a.status = 'approved';
$$;

-- ---- 2. calendar copies ---------------------------------------------------------
CREATE OR REPLACE FUNCTION public.record_adventure_completion()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_adv uuid;
  v_owner uuid;
  v_single boolean;
  v_day date;
BEGIN
  IF NEW.status = OLD.status THEN
    RETURN NEW;
  END IF;
  SELECT a.adventure_id, a.user_id, a.rhythm->>'type' = 'single'
    INTO v_adv, v_owner, v_single
  FROM public.activities a WHERE a.id = NEW.activity_id;
  IF v_adv IS NULL THEN
    RETURN NEW;
  END IF;

  -- Undone on the calendar: take the outing back unless something was added to it.
  IF OLD.status = 'completed' THEN
    DELETE FROM public.adventure_completions
    WHERE user_id = v_owner AND adventure_id = v_adv
      AND completed_on = OLD.scheduled_for AND source = 'calendar'
      AND rating IS NULL AND review IS NULL AND time_sec IS NULL;
  END IF;
  IF NEW.status NOT IN ('completed', 'missed') THEN
    RETURN NEW;
  END IF;

  IF v_single THEN
    -- Every day resolved, and at least one actually done.
    IF EXISTS (
      SELECT 1 FROM public.activity_instances
      WHERE activity_id = NEW.activity_id AND status = 'pending'
    ) THEN
      RETURN NEW;
    END IF;
    SELECT max(scheduled_for) INTO v_day FROM public.activity_instances
    WHERE activity_id = NEW.activity_id AND status = 'completed';
  ELSIF NEW.status = 'completed' THEN
    v_day := NEW.scheduled_for;
  END IF;
  IF v_day IS NULL THEN
    RETURN NEW;
  END IF;

  INSERT INTO public.adventure_completions (user_id, adventure_id, completed_on, source)
  SELECT v_owner, v_adv, v_day, 'calendar'
  WHERE NOT EXISTS (
    SELECT 1 FROM public.adventure_completions
    WHERE user_id = v_owner AND adventure_id = v_adv AND completed_on = v_day
  );
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.record_adventure_completion_member()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_adv uuid;
  v_activity uuid;
  v_single boolean;
  v_day date;
BEGIN
  SELECT a.adventure_id, a.id, a.rhythm->>'type' = 'single', i.scheduled_for
    INTO v_adv, v_activity, v_single, v_day
  FROM public.community_owned_instances i
  JOIN public.community_owned_activities a ON a.id = i.activity_id
  WHERE i.id = NEW.instance_id;
  IF v_adv IS NULL THEN
    RETURN NEW;
  END IF;

  IF v_single THEN
    -- The member has marked every day, and at least one as done.
    IF EXISTS (
      SELECT 1 FROM public.community_owned_instances i
      WHERE i.activity_id = v_activity
        AND NOT EXISTS (
          SELECT 1 FROM public.community_owned_instance_members m
          WHERE m.instance_id = i.id AND m.user_id = NEW.user_id
        )
    ) THEN
      RETURN NEW;
    END IF;
    SELECT max(i.scheduled_for) INTO v_day
    FROM public.community_owned_instances i
    JOIN public.community_owned_instance_members m ON m.instance_id = i.id
    WHERE i.activity_id = v_activity AND m.user_id = NEW.user_id AND m.status = 'completed';
  ELSIF NEW.status <> 'completed' THEN
    RETURN NEW;
  END IF;
  IF v_day IS NULL THEN
    RETURN NEW;
  END IF;

  INSERT INTO public.adventure_completions (user_id, adventure_id, completed_on, source)
  SELECT NEW.user_id, v_adv, v_day, 'calendar'
  WHERE NOT EXISTS (
    SELECT 1 FROM public.adventure_completions
    WHERE user_id = NEW.user_id AND adventure_id = v_adv AND completed_on = v_day
  );
  RETURN NEW;
END;
$$;

-- Same as 0106, except each outing has its own id.
CREATE OR REPLACE FUNCTION public.get_my_level_results()
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = public
AS $$
  SELECT coalesce(jsonb_agg(r.obj), '[]'::jsonb) FROM (
    SELECT jsonb_build_object(
      'id', l.id, 'kind', l.kind, 'date', l.occurred_on, 'distanceM', l.distance_m,
      'timeSec', l.time_sec, 'climbM', l.climb_m, 'packKg', l.pack_kg,
      'source', 'manual', 'estimated', l.estimated, 'label', NULL, 'adventureId', NULL) AS obj
    FROM public.level_results l
    WHERE l.user_id = auth.uid()

    UNION ALL
    SELECT jsonb_build_object(
      'id', c.id || ':' || (x.ex->>'id') || ':' || coalesce(s.st->>'set', ''),
      'kind', x.ex->>'type',
      'date', coalesce(i.scheduled_for, c.occurred_at::date),
      'distanceM', s.st->'distanceM', 'timeSec', s.st->'timeSec',
      'climbM', s.st->'climbM', 'packKg', s.st->'packKg',
      'source', 'workout', 'estimated', false, 'label', i.name, 'adventureId', i.adventure_id)
    FROM public.completions c
    LEFT JOIN LATERAL (
      SELECT ai.scheduled_for, a.name, a.adventure_id
      FROM public.completion_instances ci
      JOIN public.activity_instances ai ON ai.id = ci.instance_id
      JOIN public.activities a ON a.id = ai.activity_id
      WHERE ci.completion_id = c.id
      ORDER BY ai.scheduled_for LIMIT 1
    ) i ON true
    CROSS JOIN LATERAL jsonb_array_elements(
      CASE WHEN jsonb_typeof(c.entry#>'{plan,exercises}') = 'array'
           THEN c.entry#>'{plan,exercises}' ELSE '[]'::jsonb END) AS x(ex)
    CROSS JOIN LATERAL jsonb_array_elements(
      CASE WHEN jsonb_typeof(c.entry->'sets') = 'array'
           THEN c.entry->'sets' ELSE '[]'::jsonb END) AS s(st)
    WHERE c.user_id = auth.uid()
      AND c.deleted_at IS NULL
      AND c.entry->>'kind' = 'workout'
      AND x.ex->>'type' IN ('run', 'hike')
      AND s.st->>'exerciseId' = x.ex->>'id'
      AND s.st->>'done' = 'true'
      AND jsonb_typeof(s.st->'distanceM') = 'number'

    UNION ALL
    SELECT jsonb_build_object(
      'id', d.id, 'kind', v.category, 'date', d.completed_on,
      'distanceM', v.distance_km * 1000, 'timeSec', d.time_sec,
      'climbM', v.elevation_gain_m, 'packKg', NULL,
      'source', 'adventure', 'estimated', false, 'label', v.name, 'adventureId', d.adventure_id)
    FROM public.adventure_completions d
    JOIN public.adventures v ON v.id = d.adventure_id
    WHERE d.user_id = auth.uid()
      AND v.category IN ('hike', 'run')
      AND v.distance_km > 0
      -- A trip of several days isn't one day's result unless its time says so.
      AND (d.time_sec IS NOT NULL OR coalesce(v.est_duration_minutes, 0) <= 1440)
  ) r;
$$;

-- ---- 3 + 4. invitations ----------------------------------------------------------
ALTER TABLE public.invitations
  ADD COLUMN IF NOT EXISTS min_level smallint CHECK (min_level BETWEEN 1 AND 99),
  ADD COLUMN IF NOT EXISTS min_level_skill text
    CHECK (min_level_skill IN ('hiking', 'sprint', 'middle', 'distance', 'ultra'));
ALTER TABLE public.invitations DROP CONSTRAINT IF EXISTS invitations_min_level_pair;
ALTER TABLE public.invitations ADD CONSTRAINT invitations_min_level_pair
  CHECK ((min_level IS NULL) = (min_level_skill IS NULL));

CREATE OR REPLACE FUNCTION public.join_invitation(p_invitation_id uuid, p_activity_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_capacity int;
  v_host uuid;
  v_count int;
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

  SELECT capacity, host_user_id INTO v_capacity, v_host FROM public.invitations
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
END;
$$;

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
  adventure_id uuid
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
    b.min_level, b.min_level_skill, b.adventure_id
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

-- Notices count the people who joined, not the person who posted it.
CREATE OR REPLACE FUNCTION public.get_invitation_activity_notices()
RETURNS TABLE (
  id uuid,
  invitation_id uuid,
  kind text,
  created_at timestamptz,
  invitation_name text,
  start_date date,
  location_name text,
  actor_label text,
  attendee_count int,
  capacity int,
  cancelled boolean
)
LANGUAGE sql
SECURITY DEFINER
STABLE
SET search_path = public
AS $$
  SELECT n.id, n.invitation_id, n.kind, n.created_at,
         i.name, i.start_date, i.location_name,
         CASE
           WHEN n.kind = 'new' AND c.name IS NOT NULL THEN c.name
           ELSE COALESCE(p.display_name, '@' || p.username, 'Someone')
         END,
         (SELECT count(*)::int FROM public.invitation_attendees x WHERE x.invitation_id = i.id AND x.user_id <> i.host_user_id),
         i.capacity,
         i.archived_at IS NOT NULL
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
$$;

NOTIFY pgrst, 'reload schema';
