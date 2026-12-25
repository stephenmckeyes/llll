-- ===========================================================================
-- 0102_push.sql — push notifications (Web Push to installed home-screen apps).
--
-- Flow, once a minute (pg_cron → push_private.tick):
--   1. queue every activity reminder that just came due;
--   2. if anything is waiting, call the site's POST /api/push (pg_net);
--   3. that route claims the batch with claim_push_batch(secret), sends it with
--      the VAPID key, and reports back with finish_push_batch(secret, …).
-- Messages, friend requests and invitations are queued by triggers as they
-- happen, so they arrive within about a minute too.
--
-- SECRETS: the VAPID key pair and the shared secret live ONLY in
-- push_private.config — a schema PostgREST doesn't expose and no API role can
-- read. They are NOT in this file or the repo; scripts/setup-push.mjs creates
-- them once. Until then tick() does nothing.
-- ===========================================================================

CREATE EXTENSION IF NOT EXISTS pg_cron;
CREATE EXTENSION IF NOT EXISTS pg_net;

CREATE SCHEMA IF NOT EXISTS push_private;
REVOKE ALL ON SCHEMA push_private FROM public, anon, authenticated;

CREATE TABLE IF NOT EXISTS push_private.config (
  id            boolean PRIMARY KEY DEFAULT true CHECK (id),
  site_url      text NOT NULL CHECK (site_url ~ '^https://[a-z0-9.-]+$'),
  vapid_public  text NOT NULL,
  vapid_private text NOT NULL,
  secret        text NOT NULL CHECK (length(secret) >= 32)
);

-- ---- What the user controls -------------------------------------------------

CREATE TABLE IF NOT EXISTS public.push_subscriptions (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id    uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  -- Only real push services: our server POSTs to this address, so it must
  -- never be an arbitrary URL.
  endpoint   text NOT NULL UNIQUE CHECK (
    length(endpoint) <= 1000 AND endpoint ~
    '^https://(fcm\.googleapis\.com|([a-z0-9-]+\.)*push\.apple\.com|([a-z0-9-]+\.)*push\.services\.mozilla\.com|([a-z0-9-]+\.)*notify\.windows\.com)/'
  ),
  p256dh     text NOT NULL CHECK (length(p256dh) BETWEEN 20 AND 200),
  auth       text NOT NULL CHECK (length(auth) BETWEEN 10 AND 100),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS push_subscriptions_user_idx ON public.push_subscriptions (user_id);
ALTER TABLE public.push_subscriptions ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS push_subscriptions_self ON public.push_subscriptions;
CREATE POLICY push_subscriptions_self ON public.push_subscriptions
  FOR SELECT USING (user_id = auth.uid());
DROP POLICY IF EXISTS push_subscriptions_self_delete ON public.push_subscriptions;
CREATE POLICY push_subscriptions_self_delete ON public.push_subscriptions
  FOR DELETE USING (user_id = auth.uid());

CREATE TABLE IF NOT EXISTS public.push_prefs (
  user_id   uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  reminders boolean NOT NULL DEFAULT true,
  messages  boolean NOT NULL DEFAULT true,
  social    boolean NOT NULL DEFAULT true,
  reviews   boolean NOT NULL DEFAULT true
);
ALTER TABLE public.push_prefs ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS push_prefs_self ON public.push_prefs;
CREATE POLICY push_prefs_self ON public.push_prefs
  FOR ALL USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());

-- A device belongs to whoever is signed in on it now, so re-subscribing moves
-- it to the caller (otherwise the last user's notices would keep arriving).
CREATE OR REPLACE FUNCTION public.save_push_subscription(
  p_endpoint text, p_p256dh text, p_auth text
) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Not signed in'; END IF;
  INSERT INTO push_subscriptions (user_id, endpoint, p256dh, auth)
  VALUES (auth.uid(), p_endpoint, p_p256dh, p_auth)
  ON CONFLICT (endpoint) DO UPDATE
    SET user_id = EXCLUDED.user_id, p256dh = EXCLUDED.p256dh, auth = EXCLUDED.auth;
  -- Keep the newest 10 devices per person.
  DELETE FROM push_subscriptions WHERE id IN (
    SELECT id FROM push_subscriptions WHERE user_id = auth.uid()
    ORDER BY created_at DESC OFFSET 10
  );
END $$;
REVOKE ALL ON FUNCTION public.save_push_subscription(text, text, text) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.save_push_subscription(text, text, text) TO authenticated;

CREATE OR REPLACE FUNCTION public.get_push_public_key() RETURNS text
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = push_private AS $$
  SELECT vapid_public FROM push_private.config;
$$;
REVOKE ALL ON FUNCTION public.get_push_public_key() FROM public, anon;
GRANT EXECUTE ON FUNCTION public.get_push_public_key() TO authenticated;

-- ---- The queue --------------------------------------------------------------

CREATE TABLE IF NOT EXISTS push_private.queue (
  id         bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id    uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  title      text NOT NULL,
  body       text NOT NULL DEFAULT '',
  url        text NOT NULL DEFAULT '/',
  dedupe     text NOT NULL UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now(),
  claimed_at timestamptz,
  attempts   smallint NOT NULL DEFAULT 0,
  sent_at    timestamptz
);
CREATE INDEX IF NOT EXISTS push_queue_waiting_idx
  ON push_private.queue (created_at) WHERE sent_at IS NULL;

-- Queue one notice, if the person has a device and wants this kind.
CREATE OR REPLACE FUNCTION push_private.enqueue(
  p_user uuid, p_kind text, p_title text, p_body text, p_url text, p_dedupe text
) RETURNS void
LANGUAGE sql SECURITY DEFINER SET search_path = public, push_private AS $$
  INSERT INTO push_private.queue (user_id, title, body, url, dedupe)
  SELECT p_user, left(p_title, 120), left(coalesce(p_body, ''), 200), p_url, p_dedupe
  WHERE EXISTS (SELECT 1 FROM public.push_subscriptions s WHERE s.user_id = p_user)
    AND coalesce((
      SELECT CASE p_kind WHEN 'reminders' THEN p.reminders WHEN 'messages' THEN p.messages
                         WHEN 'social' THEN p.social WHEN 'reviews' THEN p.reviews ELSE true END
      FROM public.push_prefs p WHERE p.user_id = p_user), true)
  ON CONFLICT (dedupe) DO NOTHING;
$$;

-- ---- Reminders --------------------------------------------------------------
-- One notice per occurrence × time of day × reminder. An activity with no time
-- counts from 9:00 in the owner's timezone. Anything more than 15 minutes late
-- (e.g. after an outage) is dropped rather than sent out of date.

CREATE OR REPLACE FUNCTION push_private.reminder_offset(r jsonb) RETURNS interval
LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE
    WHEN r ? 'amount' THEN
      CASE r->>'unit'
        WHEN 'minutes' THEN make_interval(mins  => (r->>'amount')::int)
        WHEN 'hours'   THEN make_interval(hours => (r->>'amount')::int)
        WHEN 'days'    THEN make_interval(days  => (r->>'amount')::int)
        WHEN 'weeks'   THEN make_interval(days  => 7 * (r->>'amount')::int)
      END
    ELSE make_interval(
      days  => coalesce((r->>'days')::int, 0),
      hours => coalesce((r->>'hours')::int, 0),
      mins  => coalesce((r->>'minutes')::int, 0))
  END;
$$;

-- One bad timezone must not stop everyone else's reminders.
CREATE OR REPLACE FUNCTION push_private.safe_tz(p text) RETURNS text
LANGUAGE plpgsql STABLE AS $$
BEGIN
  PERFORM now() AT TIME ZONE p;
  RETURN coalesce(p, 'UTC');
EXCEPTION WHEN OTHERS THEN RETURN 'UTC';
END $$;

CREATE OR REPLACE FUNCTION push_private.due_reminders(p_now timestamptz)
RETURNS TABLE (user_id uuid, title text, body text, url text, dedupe text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, push_private AS $$
  SELECT a.user_id,
         coalesce(i.name, a.name),
         CASE WHEN t.hhmm IS NULL THEN to_char(i.scheduled_for, 'Dy, Mon FMDD')
              WHEN i.scheduled_for = (p_now AT TIME ZONE z.tz)::date THEN 'Today at ' || z.label
              WHEN i.scheduled_for = (p_now AT TIME ZONE z.tz)::date + 1 THEN 'Tomorrow at ' || z.label
              ELSE to_char(i.scheduled_for, 'Dy, Mon FMDD') || ' at ' || z.label END,
         '/?view=day&date=' || i.scheduled_for,
         'rem:' || i.id || ':' || coalesce(t.hhmm, '-') || ':' || extract(epoch FROM o.off)::bigint
  FROM public.activities a
  JOIN public.profiles p ON p.id = a.user_id
  JOIN public.activity_instances i ON i.activity_id = a.id
  CROSS JOIN LATERAL (
    SELECT x AS hhmm FROM unnest(a.scheduled_times) x WHERE x ~ '^([01][0-9]|2[0-3]):[0-5][0-9]'
    UNION ALL SELECT NULL WHERE coalesce(array_length(a.scheduled_times, 1), 0) = 0
  ) t
  CROSS JOIN LATERAL (SELECT push_private.reminder_offset(r) AS off
                      FROM jsonb_array_elements(a.reminders) r) o
  CROSS JOIN LATERAL (
    SELECT push_private.safe_tz(p.timezone) AS tz,
           CASE WHEN p.time_format = '24h' THEN left(t.hhmm, 5)
                ELSE to_char(left(t.hhmm, 5)::time, 'FMHH12:MI AM') END AS label
  ) z
  WHERE a.archived_at IS NULL
    AND jsonb_typeof(a.reminders) = 'array' AND a.reminders <> '[]'::jsonb
    AND i.status = 'pending'
    AND i.scheduled_for BETWEEN (p_now::date - 1) AND (p_now::date + 32)
    AND o.off IS NOT NULL
    AND ((i.scheduled_for + coalesce(left(t.hhmm, 5), '09:00')::time - o.off) AT TIME ZONE z.tz)
        BETWEEN p_now - interval '15 minutes' AND p_now
    AND EXISTS (SELECT 1 FROM public.push_subscriptions s WHERE s.user_id = a.user_id);
$$;

-- ---- The once-a-minute job --------------------------------------------------

CREATE OR REPLACE FUNCTION push_private.tick() RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, push_private AS $$
DECLARE c push_private.config;
BEGIN
  SELECT * INTO c FROM push_private.config;
  IF NOT FOUND THEN RETURN; END IF;

  PERFORM push_private.enqueue(d.user_id, 'reminders', d.title, d.body, d.url, d.dedupe)
  FROM push_private.due_reminders(now()) d;

  IF EXISTS (
    SELECT 1 FROM push_private.queue
    WHERE sent_at IS NULL AND attempts < 3
      AND created_at > now() - interval '1 hour'
      AND (claimed_at IS NULL OR claimed_at < now() - interval '3 minutes')
  ) THEN
    PERFORM net.http_post(
      url := c.site_url || '/api/push',
      headers := jsonb_build_object('content-type', 'application/json',
                                    'authorization', 'Bearer ' || c.secret),
      body := '{}'::jsonb,
      timeout_milliseconds := 20000);
  END IF;
END $$;

-- Old rows only exist to prevent repeats; 40 days covers the longest reminder.
CREATE OR REPLACE FUNCTION push_private.cleanup() RETURNS void
LANGUAGE sql SECURITY DEFINER SET search_path = push_private AS $$
  DELETE FROM push_private.queue WHERE created_at < now() - interval '40 days';
  DELETE FROM cron.job_run_details WHERE end_time < now() - interval '2 days';
$$;

-- ---- What /api/push calls ---------------------------------------------------

CREATE OR REPLACE FUNCTION push_private.check_secret(p_secret text) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = push_private AS $$
  SELECT EXISTS (SELECT 1 FROM push_private.config c
                 WHERE p_secret IS NOT NULL
                   AND sha256(convert_to(c.secret, 'UTF8')) = sha256(convert_to(p_secret, 'UTF8')));
$$;

CREATE OR REPLACE FUNCTION public.claim_push_batch(p_secret text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, push_private AS $$
DECLARE result jsonb;
BEGIN
  IF NOT push_private.check_secret(p_secret) THEN RAISE EXCEPTION 'Not allowed'; END IF;
  WITH picked AS (
    SELECT id FROM push_private.queue
    WHERE sent_at IS NULL AND attempts < 3
      AND created_at > now() - interval '1 hour'
      AND (claimed_at IS NULL OR claimed_at < now() - interval '3 minutes')
    ORDER BY created_at LIMIT 200 FOR UPDATE SKIP LOCKED
  ), claimed AS (
    UPDATE push_private.queue q SET claimed_at = now(), attempts = attempts + 1
    FROM picked WHERE q.id = picked.id RETURNING q.*
  )
  SELECT jsonb_build_object(
    'publicKey', c.vapid_public, 'privateKey', c.vapid_private, 'subject', c.site_url,
    'items', coalesce((
      SELECT jsonb_agg(jsonb_build_object(
        'id', q.id, 'title', q.title, 'body', q.body, 'url', q.url,
        'devices', (SELECT coalesce(jsonb_agg(jsonb_build_object(
                      'id', s.id, 'endpoint', s.endpoint, 'p256dh', s.p256dh, 'auth', s.auth)), '[]')
                    FROM public.push_subscriptions s WHERE s.user_id = q.user_id)))
      FROM claimed q), '[]'::jsonb))
  INTO result FROM push_private.config c;
  RETURN result;
END $$;

CREATE OR REPLACE FUNCTION public.finish_push_batch(
  p_secret text, p_sent bigint[], p_gone uuid[]
) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, push_private AS $$
BEGIN
  IF NOT push_private.check_secret(p_secret) THEN RAISE EXCEPTION 'Not allowed'; END IF;
  UPDATE push_private.queue SET sent_at = now() WHERE id = ANY (p_sent);
  DELETE FROM public.push_subscriptions WHERE id = ANY (p_gone);
END $$;

REVOKE ALL ON FUNCTION public.claim_push_batch(text) FROM public;
REVOKE ALL ON FUNCTION public.finish_push_batch(text, bigint[], uuid[]) FROM public;
GRANT EXECUTE ON FUNCTION public.claim_push_batch(text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.finish_push_batch(text, bigint[], uuid[]) TO anon, authenticated;

-- "Send me a test": queued like everything else, so it proves the whole path.
CREATE OR REPLACE FUNCTION public.send_test_push() RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, push_private AS $$
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Not signed in'; END IF;
  PERFORM push_private.enqueue(auth.uid(), 'test', 'Mission', 'Notifications are working.',
    '/settings/notifications', 'test:' || auth.uid() || ':' || to_char(now(), 'YYYYMMDDHH24MI'));
END $$;
REVOKE ALL ON FUNCTION public.send_test_push() FROM public, anon;
GRANT EXECUTE ON FUNCTION public.send_test_push() TO authenticated;

-- ---- Social triggers --------------------------------------------------------
-- A notice must never break the write that caused it: errors are swallowed.
-- Message text is left out (lock screens are public).

CREATE OR REPLACE FUNCTION push_private.person(p_id uuid) RETURNS text
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT coalesce((SELECT coalesce(nullif(display_name, ''), '@' || username)
                   FROM public.profiles WHERE id = p_id), 'Someone');
$$;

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
      '/notifications', 'ia:' || NEW.id);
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

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['messages', 'friendships', 'community_invites',
                           'invitation_activity_notices', 'invitation_change_notices'] LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS push_on_social ON public.%I', t);
    EXECUTE format('CREATE TRIGGER push_on_social AFTER INSERT ON public.%I
                    FOR EACH ROW EXECUTE FUNCTION push_private.on_social()', t);
  END LOOP;
END $$;

-- ---- Lock down + schedule ---------------------------------------------------

REVOKE ALL ON ALL TABLES IN SCHEMA push_private FROM public, anon, authenticated;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA push_private FROM public, anon, authenticated;

SELECT cron.schedule('mission-push', '* * * * *', 'SELECT push_private.tick()');
SELECT cron.schedule('mission-push-cleanup', '23 9 * * *', 'SELECT push_private.cleanup()');

NOTIFY pgrst, 'reload schema';
