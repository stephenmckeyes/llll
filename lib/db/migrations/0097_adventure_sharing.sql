-- ===========================================================================
-- 0097_adventure_sharing.sql — share an adventure as an invitation or onto a
-- community calendar, and credit everyone who then does it.
--
-- 1. invitations.adventure_id / community_owned_activities.adventure_id link
--    a shared copy back to its adventure. "+ Add to my calendar" from an
--    invitation copies the link onto the attendee's activity, so completing
--    it marks the adventure done for them (0096's trigger).
-- 2. set_community_activity_adventure: links a community activity
--    (can_add_activities; approved adventures only).
-- 3. A member marking their OWN status on a per-member ('aggregate')
--    community activity gets the credit. A shared one-mark ('collective')
--    completion credits nobody: it doesn't say who went.
-- 4. FIX: a multi-day outing (a 'single' with one occurrence per day) counted
--    as done after its first day. It now waits until no day is still open.
--
-- Safe to re-run.
-- ===========================================================================

ALTER TABLE public.invitations
  ADD COLUMN IF NOT EXISTS adventure_id uuid
    REFERENCES public.adventures(id) ON DELETE SET NULL;
ALTER TABLE public.community_owned_activities
  ADD COLUMN IF NOT EXISTS adventure_id uuid
    REFERENCES public.adventures(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS invitations_adventure_idx
  ON public.invitations (adventure_id) WHERE adventure_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS community_owned_activities_adventure_idx
  ON public.community_owned_activities (adventure_id) WHERE adventure_id IS NOT NULL;

CREATE OR REPLACE FUNCTION public.set_community_activity_adventure(
  p_activity_id uuid, p_adventure_id uuid
)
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
  IF NOT EXISTS (
    SELECT 1 FROM public.adventures WHERE id = p_adventure_id AND status = 'approved'
  ) THEN
    RAISE EXCEPTION 'adventure not available';
  END IF;
  UPDATE public.community_owned_activities
     SET adventure_id = p_adventure_id
   WHERE id = p_activity_id;
END;
$$;
REVOKE ALL ON FUNCTION public.set_community_activity_adventure(uuid, uuid) FROM public;
GRANT EXECUTE ON FUNCTION public.set_community_activity_adventure(uuid, uuid) TO authenticated;

-- ---------------------------------------------------------------------------
-- Personal calendar copy → done (replaces 0096's version).
-- ---------------------------------------------------------------------------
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
  IF NEW.status = OLD.status OR NEW.status NOT IN ('completed', 'missed') THEN
    RETURN NEW;
  END IF;
  SELECT a.adventure_id, a.user_id, a.rhythm->>'type' = 'single'
    INTO v_adv, v_owner, v_single
  FROM public.activities a WHERE a.id = NEW.activity_id;
  IF v_adv IS NULL THEN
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
  VALUES (v_owner, v_adv, v_day, 'calendar')
  ON CONFLICT (user_id, adventure_id) DO NOTHING;
  RETURN NEW;
END;
$$;

-- ---------------------------------------------------------------------------
-- Per-member community mark → done for that member.
-- ---------------------------------------------------------------------------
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
  VALUES (NEW.user_id, v_adv, v_day, 'calendar')
  ON CONFLICT (user_id, adventure_id) DO NOTHING;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS record_adventure_completion_member_trg
  ON public.community_owned_instance_members;
CREATE TRIGGER record_adventure_completion_member_trg
  AFTER INSERT OR UPDATE OF status ON public.community_owned_instance_members
  FOR EACH ROW EXECUTE FUNCTION public.record_adventure_completion_member();

NOTIFY pgrst, 'reload schema';
