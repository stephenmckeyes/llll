-- 0114: security hardening. The API lets a signed-in person write their own rows
-- directly, so anything that must not be self-chosen is enforced here.

-- 1. Nobody can make themselves an admin or claim another person's email.
CREATE OR REPLACE FUNCTION public.guard_profile() RETURNS trigger
LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF current_user NOT IN ('anon', 'authenticated') THEN RETURN NEW; END IF;
  IF TG_OP = 'INSERT' THEN
    NEW.is_admin := false;
    NEW.email := auth.jwt() ->> 'email';
  ELSE
    NEW.id := OLD.id;
    NEW.is_admin := OLD.is_admin;
    NEW.email := OLD.email;
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS guard_profile_trg ON public.profiles;
CREATE TRIGGER guard_profile_trg BEFORE INSERT OR UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.guard_profile();

-- 2. A friendship starts as a request; only the answer can change.
CREATE OR REPLACE FUNCTION public.guard_friendship() RETURNS trigger
LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF current_user NOT IN ('anon', 'authenticated') THEN RETURN NEW; END IF;
  IF TG_OP = 'INSERT' THEN
    IF NEW.status <> 'pending' THEN RAISE EXCEPTION 'A friendship starts as a request'; END IF;
  ELSE
    NEW.id := OLD.id; NEW.requester_id := OLD.requester_id; NEW.addressee_id := OLD.addressee_id;
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS guard_friendship_trg ON public.friendships;
CREATE TRIGGER guard_friendship_trg BEFORE INSERT OR UPDATE ON public.friendships
  FOR EACH ROW EXECUTE FUNCTION public.guard_friendship();

-- 3. The person who received a message can mark it read, nothing else.
CREATE OR REPLACE FUNCTION public.guard_message() RETURNS trigger
LANGUAGE plpgsql SET search_path = public AS $$
DECLARE v_read timestamptz := NEW.read_at;
BEGIN
  IF current_user NOT IN ('anon', 'authenticated') THEN RETURN NEW; END IF;
  NEW := OLD;
  NEW.read_at := v_read;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS guard_message_trg ON public.messages;
CREATE TRIGGER guard_message_trg BEFORE UPDATE ON public.messages
  FOR EACH ROW EXECUTE FUNCTION public.guard_message();

-- 4. Only your own activities can be shared, and a share can't be re-aimed.
CREATE OR REPLACE FUNCTION public.guard_share() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF TG_OP = 'UPDATE' THEN
    NEW.activity_id := OLD.activity_id; NEW.owner_id := OLD.owner_id;
    NEW.shared_with_id := OLD.shared_with_id;
  ELSIF NOT EXISTS (SELECT 1 FROM public.activities a
                    WHERE a.id = NEW.activity_id AND a.user_id = NEW.owner_id) THEN
    RAISE EXCEPTION 'Not your activity';
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS guard_share_trg ON public.activity_shares;
CREATE TRIGGER guard_share_trg BEFORE INSERT OR UPDATE ON public.activity_shares
  FOR EACH ROW EXECUTE FUNCTION public.guard_share();

-- 5. Watching needs a share of THAT activity (the old check compared a column to itself).
DROP POLICY IF EXISTS activity_watches_self_insert ON public.activity_watches;
CREATE POLICY activity_watches_self_insert ON public.activity_watches FOR INSERT TO authenticated
  WITH CHECK (watcher_id = auth.uid() AND EXISTS (
    SELECT 1 FROM public.activity_shares s
    WHERE s.activity_id = activity_watches.activity_id
      AND s.shared_with_id = auth.uid() AND s.share_progress));
DROP POLICY IF EXISTS activity_watches_self_update ON public.activity_watches;
CREATE POLICY activity_watches_self_update ON public.activity_watches FOR UPDATE TO authenticated
  USING (watcher_id = auth.uid())
  WITH CHECK (watcher_id = auth.uid() AND EXISTS (
    SELECT 1 FROM public.activity_shares s
    WHERE s.activity_id = activity_watches.activity_id
      AND s.shared_with_id = auth.uid() AND s.share_progress));

-- 6. A logged completion can only point at your own occurrence.
DROP POLICY IF EXISTS completion_instances_self ON public.completion_instances;
CREATE POLICY completion_instances_self ON public.completion_instances FOR ALL TO authenticated
  USING (EXISTS (SELECT 1 FROM public.completions c
                 WHERE c.id = completion_id AND c.user_id = auth.uid()))
  WITH CHECK (EXISTS (SELECT 1 FROM public.completions c
                      WHERE c.id = completion_id AND c.user_id = auth.uid())
    AND EXISTS (SELECT 1 FROM public.activity_instances i
                JOIN public.activities a ON a.id = i.activity_id
                WHERE i.id = instance_id AND a.user_id = auth.uid()));

-- 7. A client can answer a coach's offer, not rewrite it.
CREATE OR REPLACE FUNCTION public.guard_offer() RETURNS trigger
LANGUAGE plpgsql SET search_path = public AS $$
DECLARE v_status text := NEW.status; v_at timestamptz := NEW.responded_at;
BEGIN
  IF current_user NOT IN ('anon', 'authenticated') THEN RETURN NEW; END IF;
  NEW := OLD;
  NEW.status := v_status; NEW.responded_at := v_at;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS guard_offer_trg ON public.coach_plan_offers;
CREATE TRIGGER guard_offer_trg BEFORE UPDATE ON public.coach_plan_offers
  FOR EACH ROW EXECUTE FUNCTION public.guard_offer();
DROP TRIGGER IF EXISTS guard_offer_trg ON public.coach_activity_offers;
CREATE TRIGGER guard_offer_trg BEFORE UPDATE ON public.coach_activity_offers
  FOR EACH ROW EXECUTE FUNCTION public.guard_offer();

-- 8. Personal activities once shared into a community are for its members only,
--    even when the community is public.
DROP POLICY IF EXISTS community_activities_select ON public.community_activities;
CREATE POLICY community_activities_select ON public.community_activities FOR SELECT TO authenticated
  USING (public.is_community_member(community_id, auth.uid()));
DO $$
DECLARE f regprocedure; d text; n text;
BEGIN
  FOREACH f IN ARRAY ARRAY['public.get_community_activities(uuid)'::regprocedure,
                           'public.get_community_instances(uuid,date,date)'::regprocedure] LOOP
    d := pg_get_functiondef(f);
    n := regexp_replace(d, 'OR EXISTS \(\s*SELECT 1\s+FROM public\.communities c\s+WHERE c\.id = p_community_id\s+AND c\.visibility = ''public''\s*\)', '', 'g');
    IF n = d THEN RAISE EXCEPTION 'could not tighten %', f; END IF;
    EXECUTE n;
  END LOOP;
END $$;

-- 9. Ending a friendship ends what was shared through it, both ways.
CREATE OR REPLACE FUNCTION public.end_friend_shares() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  DELETE FROM public.daily_total_shares
    WHERE (owner_id, shared_with_id) IN ((OLD.requester_id, OLD.addressee_id), (OLD.addressee_id, OLD.requester_id));
  IF NOT EXISTS (SELECT 1 FROM public.coaching_relationships c WHERE c.status = 'active'
      AND (c.coach_user_id, c.client_user_id) IN ((OLD.requester_id, OLD.addressee_id), (OLD.addressee_id, OLD.requester_id))) THEN
    DELETE FROM public.activity_watches w USING public.activities a
      WHERE a.id = w.activity_id
        AND (a.user_id, w.watcher_id) IN ((OLD.requester_id, OLD.addressee_id), (OLD.addressee_id, OLD.requester_id));
    DELETE FROM public.activity_shares
      WHERE (owner_id, shared_with_id) IN ((OLD.requester_id, OLD.addressee_id), (OLD.addressee_id, OLD.requester_id));
  END IF;
  RETURN OLD;
END $$;
DROP TRIGGER IF EXISTS end_friend_shares_trg ON public.friendships;
CREATE TRIGGER end_friend_shares_trg AFTER DELETE ON public.friendships
  FOR EACH ROW EXECUTE FUNCTION public.end_friend_shares();

-- 10. Signed-out callers get nothing except the public community calendar, the
--     private calendar link and the push sender (both need their own secret).
ALTER TABLE public._applied_migrations ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public._applied_migrations FROM anon, authenticated;
REVOKE ALL ON ALL TABLES IN SCHEMA public FROM anon;
REVOKE TRUNCATE, TRIGGER, REFERENCES ON ALL TABLES IN SCHEMA public FROM authenticated;
ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON TABLES FROM anon;
ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE EXECUTE ON FUNCTIONS FROM anon;
DO $$
DECLARE f record;
BEGIN
  FOR f IN SELECT p.oid::regprocedure AS sig, p.proname,
                  has_function_privilege('authenticated', p.oid, 'execute') AS auth_ok
           FROM pg_proc p WHERE p.pronamespace = 'public'::regnamespace AND p.prokind = 'f' LOOP
    CONTINUE WHEN f.proname IN ('get_public_community_calendar', 'get_instances_by_ics_token',
                                'claim_push_batch', 'finish_push_batch');
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon', f.sig);
    IF f.auth_ok THEN EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO authenticated', f.sig); END IF;
  END LOOP;
END $$;
REVOKE ALL ON FUNCTION public._post_community_system(uuid, text, jsonb) FROM authenticated;
REVOKE ALL ON FUNCTION public._community_display_name(uuid) FROM authenticated;

NOTIFY pgrst, 'reload schema';
