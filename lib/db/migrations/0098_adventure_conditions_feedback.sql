-- ===========================================================================
-- 0098_adventure_conditions_feedback.sql
--
--   adventure_conditions — "what's it like right now": dated reports from
--                          people who were there (good / fair / poor / closed +
--                          a note). One per person per adventure per day.
--   adventure_feedback   — on an approved adventure: a suggested edit (only
--                          the changed fields, as jsonb) or a reported problem.
--                          Goes to the platform admin; the sender sees the
--                          outcome. One open item of each kind per person.
-- ===========================================================================

CREATE TABLE IF NOT EXISTS public.adventure_conditions (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  adventure_id uuid NOT NULL REFERENCES public.adventures(id) ON DELETE CASCADE,
  user_id      uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  observed_on  date NOT NULL,
  status       text NOT NULL CHECK (status IN ('good','fair','poor','closed')),
  body         text CHECK (body IS NULL OR char_length(body) <= 1000),
  created_at   timestamptz NOT NULL DEFAULT now(),
  UNIQUE (adventure_id, user_id, observed_on)
);
CREATE INDEX IF NOT EXISTS adventure_conditions_recent_idx
  ON public.adventure_conditions (adventure_id, observed_on DESC);

ALTER TABLE public.adventure_conditions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS adventure_conditions_select ON public.adventure_conditions;
CREATE POLICY adventure_conditions_select ON public.adventure_conditions FOR SELECT USING (
  user_id = auth.uid() OR public.is_platform_admin()
);
-- Not in the future (one day of slack for time zones ahead of the server).
DROP POLICY IF EXISTS adventure_conditions_insert ON public.adventure_conditions;
CREATE POLICY adventure_conditions_insert ON public.adventure_conditions FOR INSERT WITH CHECK (
  user_id = auth.uid()
  AND observed_on <= current_date + 1
  AND EXISTS (SELECT 1 FROM public.adventures a WHERE a.id = adventure_id AND a.status = 'approved')
);
DROP POLICY IF EXISTS adventure_conditions_update ON public.adventure_conditions;
CREATE POLICY adventure_conditions_update ON public.adventure_conditions FOR UPDATE
  USING (user_id = auth.uid())
  WITH CHECK (
    user_id = auth.uid()
    AND observed_on <= current_date + 1
    AND EXISTS (SELECT 1 FROM public.adventures a WHERE a.id = adventure_id AND a.status = 'approved')
  );
DROP POLICY IF EXISTS adventure_conditions_delete ON public.adventure_conditions;
CREATE POLICY adventure_conditions_delete ON public.adventure_conditions FOR DELETE
  USING (user_id = auth.uid() OR public.is_platform_admin());

-- Reports with the reporter's public name (profiles are owner-only).
CREATE OR REPLACE FUNCTION public.get_adventure_conditions(p_adventure_id uuid)
RETURNS TABLE (id uuid, user_id uuid, username text, display_name text,
               observed_on date, status text, body text)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT c.id, c.user_id, p.username, p.display_name, c.observed_on, c.status, c.body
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

-- Latest report per adventure, for the list (the app decides what's stale).
CREATE OR REPLACE FUNCTION public.get_adventure_latest_conditions()
RETURNS TABLE (adventure_id uuid, observed_on date, status text)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT DISTINCT ON (c.adventure_id) c.adventure_id, c.observed_on, c.status
  FROM public.adventure_conditions c
  JOIN public.adventures a ON a.id = c.adventure_id
  WHERE auth.uid() IS NOT NULL AND a.status = 'approved'
  ORDER BY c.adventure_id, c.observed_on DESC, c.created_at DESC;
$$;
REVOKE ALL ON FUNCTION public.get_adventure_latest_conditions() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_adventure_latest_conditions() TO authenticated;

-- ---------------------------------------------------------------------------
-- Suggested edits + reported problems
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.adventure_feedback (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  adventure_id uuid NOT NULL REFERENCES public.adventures(id) ON DELETE CASCADE,
  user_id      uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  kind         text NOT NULL CHECK (kind IN ('edit','problem')),
  reason       text CHECK (reason IS NULL OR reason IN
                 ('unsafe','closed','wrong_info','duplicate','inappropriate','other')),
  note         text CHECK (note IS NULL OR char_length(note) <= 1000),
  changes      jsonb CHECK (changes IS NULL OR
                 (jsonb_typeof(changes) = 'object' AND pg_column_size(changes) < 32768)),
  status       text NOT NULL DEFAULT 'open' CHECK (status IN ('open','accepted','dismissed')),
  handled_by   uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  handled_at   timestamptz,
  created_at   timestamptz NOT NULL DEFAULT now(),
  CHECK ((kind = 'edit') = (changes IS NOT NULL)),
  CHECK ((kind = 'problem') = (reason IS NOT NULL))
);
CREATE UNIQUE INDEX IF NOT EXISTS adventure_feedback_one_open
  ON public.adventure_feedback (adventure_id, user_id, kind) WHERE status = 'open';
CREATE INDEX IF NOT EXISTS adventure_feedback_open_idx
  ON public.adventure_feedback (created_at) WHERE status = 'open';

ALTER TABLE public.adventure_feedback ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS adventure_feedback_select ON public.adventure_feedback;
CREATE POLICY adventure_feedback_select ON public.adventure_feedback FOR SELECT USING (
  user_id = auth.uid() OR public.is_platform_admin()
);
DROP POLICY IF EXISTS adventure_feedback_insert ON public.adventure_feedback;
CREATE POLICY adventure_feedback_insert ON public.adventure_feedback FOR INSERT WITH CHECK (
  user_id = auth.uid() AND status = 'open' AND handled_by IS NULL AND handled_at IS NULL
  AND EXISTS (SELECT 1 FROM public.adventures a WHERE a.id = adventure_id AND a.status = 'approved')
);
-- Withdraw your own while it's waiting. (No UPDATE policy: outcomes are set
-- only through resolve_adventure_feedback.)
DROP POLICY IF EXISTS adventure_feedback_delete ON public.adventure_feedback;
CREATE POLICY adventure_feedback_delete ON public.adventure_feedback FOR DELETE USING (
  user_id = auth.uid() AND status = 'open'
);

CREATE OR REPLACE FUNCTION public.resolve_adventure_feedback(p_id uuid, p_status text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT public.is_platform_admin() THEN
    RAISE EXCEPTION 'Only an admin can handle this.';
  END IF;
  IF p_status NOT IN ('accepted','dismissed') THEN
    RAISE EXCEPTION 'Unknown status.';
  END IF;
  UPDATE public.adventure_feedback
     SET status = p_status, handled_by = auth.uid(), handled_at = now()
   WHERE id = p_id AND status = 'open';
  IF NOT FOUND THEN
    RAISE EXCEPTION 'That was already handled.';
  END IF;
END;
$$;
REVOKE ALL ON FUNCTION public.resolve_adventure_feedback(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.resolve_adventure_feedback(uuid, text) TO authenticated;

-- Admin queue with sender names; empty for everyone else.
CREATE OR REPLACE FUNCTION public.get_open_adventure_feedback()
RETURNS TABLE (id uuid, adventure_id uuid, username text, display_name text,
               kind text, reason text, note text, changes jsonb, created_at timestamptz)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT f.id, f.adventure_id, p.username, p.display_name,
         f.kind, f.reason, f.note, f.changes, f.created_at
  FROM public.adventure_feedback f
  LEFT JOIN public.profiles p ON p.id = f.user_id
  WHERE f.status = 'open' AND public.is_platform_admin()
  ORDER BY f.created_at;
$$;
REVOKE ALL ON FUNCTION public.get_open_adventure_feedback() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_open_adventure_feedback() TO authenticated;

NOTIFY pgrst, 'reload schema';
