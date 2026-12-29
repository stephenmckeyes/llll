-- 0124: one saved city per person, instead of asking the phone where it is.
-- "Nearest", distances and Nearby invitations are measured from its center.
-- Private to its owner.

CREATE TABLE IF NOT EXISTS public.home_cities (
  user_id    uuid PRIMARY KEY DEFAULT auth.uid() REFERENCES public.profiles(id) ON DELETE CASCADE,
  name       text NOT NULL CHECK (length(name) BETWEEN 1 AND 120),
  lat        double precision NOT NULL CHECK (lat BETWEEN -90 AND 90),
  lng        double precision NOT NULL CHECK (lng BETWEEN -180 AND 180),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.home_cities ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS home_cities_own ON public.home_cities;
CREATE POLICY home_cities_own ON public.home_cities FOR ALL TO authenticated
  USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());
REVOKE ALL ON public.home_cities FROM anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.home_cities TO authenticated;
