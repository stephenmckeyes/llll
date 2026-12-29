-- 0125: close the side doors the Supabase security check pointed at.
--
-- Signed-in people can call every function in "public" that they may execute, not only the
-- ones the app uses. This leaves them the ones the app uses.

-- 1. New functions start closed: a migration must GRANT EXECUTE on purpose.
ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE EXECUTE ON FUNCTIONS FROM authenticated;

-- 2. The access rules' own questions ("is this person in this group?") could be asked about
-- ANYONE. They move to a schema the API can't reach. The rules on tables follow them there by
-- themselves; other functions keep calling the public names, which now only pass the question on.
-- To change what one of these decides, change the one in "private".
CREATE SCHEMA IF NOT EXISTS private;
REVOKE ALL ON SCHEMA private FROM PUBLIC, anon, authenticated;

ALTER FUNCTION public.is_community_member(uuid, uuid) SET SCHEMA private;
CREATE FUNCTION public.is_community_member(p_community_id uuid, p_user_id uuid) RETURNS boolean
  LANGUAGE sql STABLE SET search_path = '' AS $$ SELECT private.is_community_member(p_community_id, p_user_id) $$;
REVOKE ALL ON FUNCTION public.is_community_member(uuid, uuid) FROM PUBLIC, anon, authenticated;

ALTER FUNCTION public.is_community_leadership(uuid, uuid) SET SCHEMA private;
CREATE FUNCTION public.is_community_leadership(p_community_id uuid, p_user_id uuid) RETURNS boolean
  LANGUAGE sql STABLE SET search_path = '' AS $$ SELECT private.is_community_leadership(p_community_id, p_user_id) $$;
REVOKE ALL ON FUNCTION public.is_community_leadership(uuid, uuid) FROM PUBLIC, anon, authenticated;

ALTER FUNCTION public.has_community_permission(uuid, uuid, text) SET SCHEMA private;
CREATE FUNCTION public.has_community_permission(p_community_id uuid, p_user_id uuid, p_perm text) RETURNS boolean
  LANGUAGE sql STABLE SET search_path = '' AS $$ SELECT private.has_community_permission(p_community_id, p_user_id, p_perm) $$;
REVOKE ALL ON FUNCTION public.has_community_permission(uuid, uuid, text) FROM PUBLIC, anon, authenticated;

ALTER FUNCTION public.can_manage_invitation(uuid, uuid) SET SCHEMA private;
CREATE FUNCTION public.can_manage_invitation(p_invitation_id uuid, p_user uuid) RETURNS boolean
  LANGUAGE sql STABLE SET search_path = '' AS $$ SELECT private.can_manage_invitation(p_invitation_id, p_user) $$;
REVOKE ALL ON FUNCTION public.can_manage_invitation(uuid, uuid) FROM PUBLIC, anon, authenticated;

ALTER FUNCTION public._invitation_audience_grants(uuid, text[], uuid[], uuid) SET SCHEMA private;
CREATE FUNCTION public._invitation_audience_grants(p_host uuid, p_audiences text[], p_community_ids uuid[], p_user uuid) RETURNS boolean
  LANGUAGE sql STABLE SET search_path = '' AS $$ SELECT private._invitation_audience_grants(p_host, p_audiences, p_community_ids, p_user) $$;
REVOKE ALL ON FUNCTION public._invitation_audience_grants(uuid, text[], uuid[], uuid) FROM PUBLIC, anon, authenticated;

ALTER FUNCTION public._invitation_invited(uuid, uuid, text[], uuid) SET SCHEMA private;
CREATE FUNCTION public._invitation_invited(p_id uuid, p_host uuid, p_audiences text[], p_user uuid) RETURNS boolean
  LANGUAGE sql STABLE SET search_path = '' AS $$ SELECT private._invitation_invited(p_id, p_host, p_audiences, p_user) $$;
REVOKE ALL ON FUNCTION public._invitation_invited(uuid, uuid, text[], uuid) FROM PUBLIC, anon, authenticated;

-- Only ever asked by other functions.
REVOKE ALL ON FUNCTION public._are_friends(uuid, uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.can_view_invitation(uuid, uuid) FROM PUBLIC, anon, authenticated;

-- 3. Nothing in the app calls these any more.
REVOKE ALL ON FUNCTION public.add_community_activity(uuid, uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.remove_community_activity(uuid, uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.get_community_activities(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.get_community_instances(uuid, date, date) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.set_community_calendar_display(uuid, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.delete_tag_cascade(uuid, text) FROM PUBLIC, anon, authenticated;

-- 4. Triggers run by themselves; nobody needs to call them. The push sender isn't signed in.
DO $$
DECLARE f regprocedure;
BEGIN
  FOR f IN SELECT oid FROM pg_proc
    WHERE pronamespace = 'public'::regnamespace AND prorettype = 'trigger'::regtype LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon, authenticated', f);
  END LOOP;
END $$;
REVOKE ALL ON FUNCTION public.claim_push_batch(text) FROM authenticated;
REVOKE ALL ON FUNCTION public.finish_push_batch(text, bigint[], uuid[]) FROM authenticated;

-- 5. Look names up only where they're meant to be.
ALTER FUNCTION public.is_terrain(jsonb) SET search_path = '';
ALTER FUNCTION push_private.safe_tz(text) SET search_path = '';
ALTER FUNCTION push_private.reminder_offset(jsonb) SET search_path = '';
ALTER FUNCTION push_private.today_body(text[], integer, integer, boolean) SET search_path = '';

-- 6. A member could send a date years ahead and mark a group's whole future as done.
CREATE OR REPLACE FUNCTION public.auto_complete_community_past_due(p_community_id uuid, p_today date)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'not authenticated';
  END IF;
  IF NOT public.is_community_member(p_community_id, auth.uid()) THEN
    RAISE EXCEPTION 'not permitted';
  END IF;

  UPDATE public.community_owned_instances i
  SET status = 'completed'
  FROM public.community_owned_activities a
  WHERE i.activity_id = a.id
    AND i.community_id = p_community_id
    AND a.auto_resolve = true
    AND a.archived_at IS NULL
    AND i.status = 'pending'
    AND i.scheduled_for < LEAST(p_today, (now() AT TIME ZONE 'utc')::date + 1);
END;
$function$;

-- 7. Someone whose rank could edit settings could give that rank every other power, or
-- move themselves to a stronger one. Ranks are up to leaders and co-leaders.
CREATE OR REPLACE FUNCTION public.create_community_rank(p_community_id uuid, p_name text, p_permissions jsonb)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_id uuid;
  v_name text := trim(p_name);
BEGIN
  IF NOT public.is_community_leadership(p_community_id, auth.uid()) THEN
    RAISE EXCEPTION 'not permitted';
  END IF;
  IF v_name = '' OR length(v_name) > 40 THEN
    RAISE EXCEPTION 'rank name must be 1–40 characters';
  END IF;

  INSERT INTO public.community_ranks (community_id, name, permissions)
  VALUES (p_community_id, v_name, COALESCE(p_permissions, '{}'::jsonb))
  RETURNING id INTO v_id;
  RETURN v_id;
EXCEPTION WHEN unique_violation THEN
  RAISE EXCEPTION 'a rank with that name already exists';
END;
$function$;

CREATE OR REPLACE FUNCTION public.update_community_rank(p_rank_id uuid, p_name text, p_permissions jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_community uuid;
  v_name text := trim(p_name);
BEGIN
  SELECT community_id INTO v_community
  FROM public.community_ranks WHERE id = p_rank_id;
  IF v_community IS NULL THEN
    RAISE EXCEPTION 'rank not found';
  END IF;
  IF NOT public.is_community_leadership(v_community, auth.uid()) THEN
    RAISE EXCEPTION 'not permitted';
  END IF;
  IF v_name = '' OR length(v_name) > 40 THEN
    RAISE EXCEPTION 'rank name must be 1–40 characters';
  END IF;

  UPDATE public.community_ranks
  SET name = v_name,
      permissions = COALESCE(p_permissions, '{}'::jsonb)
  WHERE id = p_rank_id;
EXCEPTION WHEN unique_violation THEN
  RAISE EXCEPTION 'a rank with that name already exists';
END;
$function$;

CREATE OR REPLACE FUNCTION public.delete_community_rank(p_rank_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_community uuid;
BEGIN
  SELECT community_id INTO v_community
  FROM public.community_ranks WHERE id = p_rank_id;
  IF v_community IS NULL THEN
    RAISE EXCEPTION 'rank not found';
  END IF;
  IF NOT public.is_community_leadership(v_community, auth.uid()) THEN
    RAISE EXCEPTION 'not permitted';
  END IF;

  UPDATE public.community_members
  SET role = 'member'
  WHERE community_id = v_community AND role = 'rank:' || p_rank_id::text;

  DELETE FROM public.community_ranks WHERE id = p_rank_id;
END;
$function$;

CREATE OR REPLACE FUNCTION public.set_member_role(p_community_id uuid, p_user_id uuid, p_role text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_target_role text;
  v_leader_count int;
  v_is_leadership boolean;
  v_label text;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'not authenticated';
  END IF;
  IF NOT public.has_community_permission(p_community_id, v_uid, 'can_promote') THEN
    RAISE EXCEPTION 'not permitted';
  END IF;

  -- Validate the target role: fixed roles or an existing rank of THIS community.
  IF p_role NOT IN ('leader', 'co_leader', 'member') THEN
    IF p_role LIKE 'rank:%' AND substring(p_role from 6) ~ '^[0-9a-fA-F-]{36}$'
       AND EXISTS (
         SELECT 1 FROM public.community_ranks
         WHERE id = substring(p_role from 6)::uuid
           AND community_id = p_community_id
       ) THEN
      NULL; -- valid rank
    ELSE
      RAISE EXCEPTION 'invalid role: %', p_role;
    END IF;
  END IF;

  SELECT role INTO v_target_role
  FROM public.community_members
  WHERE community_id = p_community_id AND user_id = p_user_id;
  IF v_target_role IS NULL THEN
    RAISE EXCEPTION 'not a member';
  END IF;

  v_is_leadership := public.is_community_leadership(p_community_id, v_uid);

  -- Escalation guard: touching leadership (granting it, or changing a
  -- current leader/co-leader) requires being real leadership yourself.
  IF (p_role IN ('leader', 'co_leader')
      OR v_target_role IN ('leader', 'co_leader'))
     AND NOT v_is_leadership THEN
    RAISE EXCEPTION 'only leaders can change leadership roles';
  END IF;

  IF p_user_id = v_uid AND NOT v_is_leadership THEN
    RAISE EXCEPTION 'ask a leader to change your own role';
  END IF;
  IF v_target_role = 'leader' AND p_role <> 'leader' THEN
    SELECT COUNT(*) INTO v_leader_count
    FROM public.community_members
    WHERE community_id = p_community_id AND role = 'leader';
    IF v_leader_count <= 1 THEN
      RAISE EXCEPTION 'cannot demote the last leader — promote someone else first';
    END IF;
  END IF;

  UPDATE public.community_members
  SET role = p_role
  WHERE community_id = p_community_id AND user_id = p_user_id;

  IF v_target_role <> p_role THEN
    v_label := CASE
      WHEN p_role = 'leader' THEN 'a leader'
      WHEN p_role = 'co_leader' THEN 'a co-leader'
      WHEN p_role = 'member' THEN 'a member'
      ELSE COALESCE(
        (SELECT name FROM public.community_ranks
          WHERE id = substring(p_role from 6)::uuid),
        'a member')
    END;
    PERFORM public._post_community_system(
      p_community_id,
      COALESCE(public._community_display_name(p_user_id), 'A member') ||
        ' is now ' || v_label,
      jsonb_build_object('type', 'role_changed', 'user_id', p_user_id, 'role', p_role)
    );
  END IF;
END;
$function$;

-- 8. A public group calendar told the whole internet which account made each activity.
CREATE OR REPLACE FUNCTION public.get_public_community_calendar(p_community_id uuid, p_from date, p_to date)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT jsonb_build_object(
    'community', jsonb_build_object(
      'id', c.id,
      'name', c.name,
      'kind', c.kind,
      'handle', c.handle,
      'description', c.description
    ),
    'activities', COALESCE((
      SELECT jsonb_agg(to_jsonb(a) - 'created_by' ORDER BY a.name)
      FROM public.community_owned_activities a
      WHERE a.community_id = c.id AND a.archived_at IS NULL
    ), '[]'::jsonb),
    'instances', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'id', i.id,
        'activity_id', i.activity_id,
        'scheduled_for', i.scheduled_for,
        'status', i.status,
        'comment', i.comment
      ))
      FROM public.community_owned_instances i
      JOIN public.community_owned_activities a2 ON a2.id = i.activity_id
      WHERE i.community_id = c.id
        AND a2.archived_at IS NULL
        AND i.scheduled_for BETWEEN p_from AND p_to
    ), '[]'::jsonb)
  )
  FROM public.communities c
  WHERE c.id = p_community_id
    AND c.public_calendar = true
    AND c.visibility = 'public';
$function$;
