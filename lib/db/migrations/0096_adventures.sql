-- ===========================================================================
-- 0096_adventures.sql — Adventures v1: a shared catalog of specific outings
-- ("Climb X", "Run Z trail", "Sunset at X", "See buffalo at the reserve").
--
--   adventures              — the catalog. Anyone submits (status 'pending');
--                             a platform admin (profiles.is_admin) approves
--                             or rejects. Approved = visible to everyone.
--   adventure_prerequisites — "do X first": required or recommended.
--   adventure_completions   — one row per (user, adventure) once done. Set
--                             automatically when a linked calendar copy is
--                             completed, or by hand ("I've done this").
--   adventure_reviews       — 1–5 stars + text, only by people who did it.
--   activities.adventure_id — links a calendar copy back to its adventure.
--
-- Submitters can edit/delete their own while pending or rejected (an edit of
-- a rejected one resubmits it); approved entries are admin-edited only.
-- Location is the adventure's own place (public by design) — never a user's.
-- ===========================================================================

CREATE OR REPLACE FUNCTION public.is_platform_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT coalesce((SELECT is_admin FROM public.profiles WHERE id = auth.uid()), false);
$$;
GRANT EXECUTE ON FUNCTION public.is_platform_admin() TO authenticated;

CREATE TABLE IF NOT EXISTS public.adventures (
  id                   uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  created_by           uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  name                 text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 120),
  description          text CHECK (description IS NULL OR char_length(description) <= 4000),
  category             text NOT NULL CHECK (category IN (
                         'hike','climb','run','bike','paddle','swim','ski',
                         'camp','wildlife','scenic','other')),
  location_label       text NOT NULL CHECK (char_length(location_label) BETWEEN 1 AND 200),
  lat                  double precision NOT NULL CHECK (lat BETWEEN -90 AND 90),
  lng                  double precision NOT NULL CHECK (lng BETWEEN -180 AND 180),
  skill_level          text NOT NULL DEFAULT 'beginner'
                         CHECK (skill_level IN ('beginner','intermediate','advanced','expert')),
  skill_notes          text CHECK (skill_notes IS NULL OR char_length(skill_notes) <= 1000),
  equipment            text[] NOT NULL DEFAULT '{}',
  distance_km          numeric(8,2) CHECK (distance_km IS NULL OR distance_km >= 0),
  elevation_gain_m     integer CHECK (elevation_gain_m IS NULL OR elevation_gain_m >= 0),
  est_duration_minutes integer CHECK (est_duration_minutes IS NULL
                         OR est_duration_minutes BETWEEN 1 AND 86400),
  min_people           integer NOT NULL DEFAULT 1 CHECK (min_people BETWEEN 1 AND 100),
  other_info           text CHECK (other_info IS NULL OR char_length(other_info) <= 2000),
  status               text NOT NULL DEFAULT 'pending'
                         CHECK (status IN ('pending','approved','rejected')),
  review_note          text CHECK (review_note IS NULL OR char_length(review_note) <= 1000),
  reviewed_by          uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  reviewed_at          timestamptz,
  created_at           timestamptz NOT NULL DEFAULT now(),
  updated_at           timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS adventures_status_idx ON public.adventures (status);
CREATE INDEX IF NOT EXISTS adventures_created_by_idx ON public.adventures (created_by);

CREATE TABLE IF NOT EXISTS public.adventure_prerequisites (
  adventure_id uuid NOT NULL REFERENCES public.adventures(id) ON DELETE CASCADE,
  requires_id  uuid NOT NULL REFERENCES public.adventures(id) ON DELETE CASCADE,
  kind         text NOT NULL DEFAULT 'required' CHECK (kind IN ('required','recommended')),
  PRIMARY KEY (adventure_id, requires_id),
  CHECK (adventure_id <> requires_id)
);

CREATE TABLE IF NOT EXISTS public.adventure_completions (
  user_id      uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  adventure_id uuid NOT NULL REFERENCES public.adventures(id) ON DELETE CASCADE,
  completed_on date NOT NULL DEFAULT current_date,
  source       text NOT NULL DEFAULT 'manual' CHECK (source IN ('manual','calendar')),
  created_at   timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, adventure_id)
);

CREATE TABLE IF NOT EXISTS public.adventure_reviews (
  adventure_id uuid NOT NULL REFERENCES public.adventures(id) ON DELETE CASCADE,
  user_id      uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  rating       smallint NOT NULL CHECK (rating BETWEEN 1 AND 5),
  body         text CHECK (body IS NULL OR char_length(body) <= 2000),
  created_at   timestamptz NOT NULL DEFAULT now(),
  updated_at   timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (adventure_id, user_id)
);

ALTER TABLE public.activities
  ADD COLUMN IF NOT EXISTS adventure_id uuid
    REFERENCES public.adventures(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS activities_adventure_idx
  ON public.activities (adventure_id) WHERE adventure_id IS NOT NULL;

-- ---------------------------------------------------------------------------
-- Status guard: non-admins can only ever write 'pending' (a new submission,
-- or an edit that resubmits a rejected one) and can't set review fields.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.adventures_guard()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  NEW.updated_at := now();
  IF public.is_platform_admin() THEN
    RETURN NEW;
  END IF;
  IF TG_OP = 'INSERT' THEN
    NEW.created_by := auth.uid();
  ELSE
    NEW.created_by := OLD.created_by;
  END IF;
  NEW.status := 'pending';
  NEW.review_note := CASE WHEN TG_OP = 'UPDATE' THEN OLD.review_note ELSE NULL END;
  NEW.reviewed_by := NULL;
  NEW.reviewed_at := NULL;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS adventures_guard_trg ON public.adventures;
CREATE TRIGGER adventures_guard_trg
  BEFORE INSERT OR UPDATE ON public.adventures
  FOR EACH ROW EXECUTE FUNCTION public.adventures_guard();

-- ---------------------------------------------------------------------------
-- RLS
-- ---------------------------------------------------------------------------
ALTER TABLE public.adventures ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.adventure_prerequisites ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.adventure_completions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.adventure_reviews ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS adventures_select ON public.adventures;
CREATE POLICY adventures_select ON public.adventures FOR SELECT USING (
  status = 'approved' OR created_by = auth.uid() OR public.is_platform_admin()
);
DROP POLICY IF EXISTS adventures_insert ON public.adventures;
CREATE POLICY adventures_insert ON public.adventures FOR INSERT
  WITH CHECK (auth.uid() IS NOT NULL);
DROP POLICY IF EXISTS adventures_update ON public.adventures;
CREATE POLICY adventures_update ON public.adventures FOR UPDATE USING (
  public.is_platform_admin()
  OR (created_by = auth.uid() AND status IN ('pending','rejected'))
);
DROP POLICY IF EXISTS adventures_delete ON public.adventures;
CREATE POLICY adventures_delete ON public.adventures FOR DELETE USING (
  public.is_platform_admin()
  OR (created_by = auth.uid() AND status IN ('pending','rejected'))
);

-- Prerequisites: visible with their adventure; written by whoever may edit it.
DROP POLICY IF EXISTS adventure_prereq_select ON public.adventure_prerequisites;
CREATE POLICY adventure_prereq_select ON public.adventure_prerequisites FOR SELECT USING (
  EXISTS (SELECT 1 FROM public.adventures a WHERE a.id = adventure_id)
);
DROP POLICY IF EXISTS adventure_prereq_write ON public.adventure_prerequisites;
CREATE POLICY adventure_prereq_write ON public.adventure_prerequisites FOR ALL USING (
  EXISTS (
    SELECT 1 FROM public.adventures a
    WHERE a.id = adventure_id
      AND (public.is_platform_admin()
           OR (a.created_by = auth.uid() AND a.status IN ('pending','rejected')))
  )
) WITH CHECK (
  EXISTS (
    SELECT 1 FROM public.adventures a
    WHERE a.id = adventure_id
      AND (public.is_platform_admin()
           OR (a.created_by = auth.uid() AND a.status IN ('pending','rejected')))
  )
);

-- Completions: your own only.
DROP POLICY IF EXISTS adventure_completions_own ON public.adventure_completions;
CREATE POLICY adventure_completions_own ON public.adventure_completions FOR ALL
  USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());

-- Reviews: public on approved adventures; write your own, only once done.
DROP POLICY IF EXISTS adventure_reviews_select ON public.adventure_reviews;
CREATE POLICY adventure_reviews_select ON public.adventure_reviews FOR SELECT USING (
  EXISTS (SELECT 1 FROM public.adventures a WHERE a.id = adventure_id)
);
DROP POLICY IF EXISTS adventure_reviews_insert ON public.adventure_reviews;
CREATE POLICY adventure_reviews_insert ON public.adventure_reviews FOR INSERT WITH CHECK (
  user_id = auth.uid()
  AND EXISTS (
    SELECT 1 FROM public.adventure_completions c
    WHERE c.user_id = auth.uid() AND c.adventure_id = adventure_reviews.adventure_id
  )
);
DROP POLICY IF EXISTS adventure_reviews_update ON public.adventure_reviews;
CREATE POLICY adventure_reviews_update ON public.adventure_reviews FOR UPDATE
  USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());
DROP POLICY IF EXISTS adventure_reviews_delete ON public.adventure_reviews;
CREATE POLICY adventure_reviews_delete ON public.adventure_reviews FOR DELETE
  USING (user_id = auth.uid() OR public.is_platform_admin());

-- ---------------------------------------------------------------------------
-- Admin review + public reviewer names + rating summary
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.set_adventure_status(
  p_adventure_id uuid, p_status text, p_note text DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT public.is_platform_admin() THEN
    RAISE EXCEPTION 'Only an admin can review adventures.';
  END IF;
  IF p_status NOT IN ('approved','rejected','pending') THEN
    RAISE EXCEPTION 'Unknown status.';
  END IF;
  UPDATE public.adventures
     SET status = p_status,
         review_note = nullif(left(trim(coalesce(p_note, '')), 1000), ''),
         reviewed_by = auth.uid(),
         reviewed_at = now()
   WHERE id = p_adventure_id;
END;
$$;
GRANT EXECUTE ON FUNCTION public.set_adventure_status(uuid, text, text) TO authenticated;

-- Reviews with the reviewer's public name (profiles are owner-only).
CREATE OR REPLACE FUNCTION public.get_adventure_reviews(p_adventure_id uuid)
RETURNS TABLE (user_id uuid, username text, display_name text, rating smallint,
               body text, updated_at timestamptz)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT r.user_id, p.username, p.display_name, r.rating, r.body, r.updated_at
  FROM public.adventure_reviews r
  JOIN public.adventures a ON a.id = r.adventure_id
  LEFT JOIN public.profiles p ON p.id = r.user_id
  WHERE r.adventure_id = p_adventure_id
    AND (a.status = 'approved' OR a.created_by = auth.uid() OR public.is_platform_admin())
  ORDER BY r.updated_at DESC;
$$;
GRANT EXECUTE ON FUNCTION public.get_adventure_reviews(uuid) TO authenticated;

-- Avg rating + review count + how many people have done it, per adventure.
CREATE OR REPLACE FUNCTION public.get_adventure_stats()
RETURNS TABLE (adventure_id uuid, avg_rating numeric, review_count integer,
               done_count integer)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT a.id,
         (SELECT round(avg(r.rating)::numeric, 1) FROM public.adventure_reviews r WHERE r.adventure_id = a.id),
         (SELECT count(*)::int FROM public.adventure_reviews r WHERE r.adventure_id = a.id),
         (SELECT count(*)::int FROM public.adventure_completions c WHERE c.adventure_id = a.id)
  FROM public.adventures a
  WHERE a.status = 'approved';
$$;
GRANT EXECUTE ON FUNCTION public.get_adventure_stats() TO authenticated;

-- ---------------------------------------------------------------------------
-- Completing a linked calendar copy marks the adventure done for its owner.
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
BEGIN
  IF NEW.status <> 'completed' OR OLD.status = 'completed' THEN
    RETURN NEW;
  END IF;
  SELECT a.adventure_id, a.user_id INTO v_adv, v_owner
  FROM public.activities a WHERE a.id = NEW.activity_id;
  IF v_adv IS NULL THEN
    RETURN NEW;
  END IF;
  INSERT INTO public.adventure_completions (user_id, adventure_id, completed_on, source)
  VALUES (v_owner, v_adv, NEW.scheduled_for, 'calendar')
  ON CONFLICT (user_id, adventure_id) DO NOTHING;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS record_adventure_completion_trg ON public.activity_instances;
CREATE TRIGGER record_adventure_completion_trg
  AFTER UPDATE OF status ON public.activity_instances
  FOR EACH ROW EXECUTE FUNCTION public.record_adventure_completion();

NOTIFY pgrst, 'reload schema';
