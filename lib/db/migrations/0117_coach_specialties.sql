-- 0117: what a coach coaches, so a level can open the coaches for that thing.
-- Keys match lib/domain/coach-specialties.ts; adding one means changing both.
ALTER TABLE public.coach_profiles
  ADD COLUMN IF NOT EXISTS specialties text[] NOT NULL DEFAULT '{}';
ALTER TABLE public.coach_profiles DROP CONSTRAINT IF EXISTS coach_profiles_specialties_known;
ALTER TABLE public.coach_profiles ADD CONSTRAINT coach_profiles_specialties_known
  CHECK (cardinality(specialties) <= 6 AND array_position(specialties, NULL) IS NULL
         AND specialties <@ ARRAY['running','hiking','strength','mobility','sleep','nutrition']);

-- NULL keeps what's there, so the version deployed before this one still works.
DROP FUNCTION IF EXISTS public.apply_as_coach(text, text, numeric, text);
CREATE OR REPLACE FUNCTION public.apply_as_coach(
  p_bio text, p_photo_url text, p_price_amount numeric, p_price_unit text,
  p_specialties text[] DEFAULT NULL
) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_status text;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'not authenticated'; END IF;
  IF p_price_unit IS NOT NULL AND p_price_unit NOT IN ('day', 'week') THEN
    RAISE EXCEPTION 'price unit must be day or week';
  END IF;
  INSERT INTO public.coach_profiles
    (user_id, bio, photo_url, price_amount, price_unit, specialties, status, updated_at)
  VALUES
    (v_uid, NULLIF(trim(coalesce(p_bio, '')), ''), NULLIF(trim(coalesce(p_photo_url, '')), ''),
     p_price_amount, p_price_unit, coalesce(p_specialties, '{}'), 'pending', now())
  ON CONFLICT (user_id) DO UPDATE SET
    bio = EXCLUDED.bio,
    photo_url = EXCLUDED.photo_url,
    price_amount = EXCLUDED.price_amount,
    price_unit = EXCLUDED.price_unit,
    specialties = coalesce(p_specialties, coach_profiles.specialties),
    updated_at = now()
  RETURNING status INTO v_status;
  RETURN v_status;
END $$;
REVOKE ALL ON FUNCTION public.apply_as_coach(text, text, numeric, text, text[]) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.apply_as_coach(text, text, numeric, text, text[]) TO authenticated;

DROP FUNCTION IF EXISTS public.get_coach_directory();
CREATE FUNCTION public.get_coach_directory()
RETURNS TABLE (user_id uuid, display_name text, username text, bio text, photo_url text,
               price_amount numeric, price_unit text, rating_avg numeric, rating_count int,
               specialties text[])
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT cp.user_id, pr.display_name, pr.username, cp.bio, cp.photo_url, cp.price_amount, cp.price_unit,
    (SELECT round(avg(r.rating), 1) FROM public.coach_reviews r WHERE r.coach_user_id = cp.user_id),
    (SELECT count(*)::int FROM public.coach_reviews r WHERE r.coach_user_id = cp.user_id),
    cp.specialties
  FROM public.coach_profiles cp
  JOIN public.profiles pr ON pr.id = cp.user_id
  WHERE cp.status = 'verified'
  ORDER BY pr.display_name NULLS LAST, pr.username NULLS LAST;
$$;
REVOKE ALL ON FUNCTION public.get_coach_directory() FROM public, anon;
GRANT EXECUTE ON FUNCTION public.get_coach_directory() TO authenticated;

DROP FUNCTION IF EXISTS public.get_pending_coach_applications();
CREATE FUNCTION public.get_pending_coach_applications()
RETURNS TABLE (user_id uuid, display_name text, username text, bio text, photo_url text,
               price_amount numeric, price_unit text, applied_at timestamptz, specialties text[])
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT cp.user_id, pr.display_name, pr.username, cp.bio, cp.photo_url,
    cp.price_amount, cp.price_unit, cp.applied_at, cp.specialties
  FROM public.coach_profiles cp
  JOIN public.profiles pr ON pr.id = cp.user_id
  WHERE cp.status = 'pending'
    AND EXISTS (SELECT 1 FROM public.profiles me WHERE me.id = auth.uid() AND me.is_admin = true)
  ORDER BY cp.applied_at;
$$;
REVOKE ALL ON FUNCTION public.get_pending_coach_applications() FROM public, anon;
GRANT EXECUTE ON FUNCTION public.get_pending_coach_applications() TO authenticated;

NOTIFY pgrst, 'reload schema';
