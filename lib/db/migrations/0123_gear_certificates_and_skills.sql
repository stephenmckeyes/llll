-- 0123: what you have and what an adventure needs. Gear and certificates (code:
-- lib/domain/kit.ts), five-step skills (steps.ts), and three new adventure types.
-- Skydiving as a level is gone from the app; its table from 0122 stays, unused.

-- ---- Adventures ------------------------------------------------------------------

ALTER TABLE public.adventures DROP CONSTRAINT IF EXISTS adventures_category_check;
ALTER TABLE public.adventures ADD CONSTRAINT adventures_category_check CHECK (category IN (
  'hike', 'climb', 'run', 'bike', 'paddle', 'swim', 'ski', 'downhill', 'surf', 'dive', 'skydive', 'camp',
  'wildlife', 'scenic', 'other'));

ALTER TABLE public.adventures
  -- NULL = the usual gear for its type; '{}' = none.
  ADD COLUMN IF NOT EXISTS gear text[] CHECK (cardinality(gear) <= 20),
  ADD COLUMN IF NOT EXISTS certificates text[] NOT NULL DEFAULT '{}' CHECK (cardinality(certificates) <= 10),
  -- The easiest and hardest step it offers, 1 to 5.
  ADD COLUMN IF NOT EXISTS skill_min smallint,
  ADD COLUMN IF NOT EXISTS skill_max smallint;
ALTER TABLE public.adventures DROP CONSTRAINT IF EXISTS adventures_skill_range;
ALTER TABLE public.adventures ADD CONSTRAINT adventures_skill_range CHECK (
  (skill_min IS NULL AND skill_max IS NULL)
  OR (skill_min IS NOT NULL AND skill_max IS NOT NULL
      AND skill_min >= 1 AND skill_max <= 5 AND skill_min <= skill_max
      AND category IN ('downhill', 'surf', 'paddle', 'bike')));

-- ---- What you have: private to each person ------------------------------------------

CREATE TABLE IF NOT EXISTS public.user_gear (
  user_id    uuid PRIMARY KEY DEFAULT auth.uid() REFERENCES public.profiles(id) ON DELETE CASCADE,
  items      text[] NOT NULL DEFAULT '{}' CHECK (cardinality(items) <= 60),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.certificates (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id    uuid NOT NULL DEFAULT auth.uid() REFERENCES public.profiles(id) ON DELETE CASCADE,
  kind       text NOT NULL CHECK (kind ~ '^[a-z0-9_]{1,30}$'),
  name       text CHECK (length(name) BETWEEN 1 AND 80),
  earned_on  date,
  expires_on date,
  -- The expiry reminder was dismissed; changing the certificate brings it back.
  dismissed  boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK ((kind = 'other') = (name IS NOT NULL)),
  CHECK (expires_on >= earned_on)
);
CREATE UNIQUE INDEX IF NOT EXISTS certificates_one_per_kind
  ON public.certificates (user_id, kind) WHERE kind <> 'other';
CREATE INDEX IF NOT EXISTS certificates_user_idx ON public.certificates (user_id);

CREATE TABLE IF NOT EXISTS public.skill_steps (
  user_id    uuid NOT NULL DEFAULT auth.uid() REFERENCES public.profiles(id) ON DELETE CASCADE,
  skill      text NOT NULL CHECK (skill ~ '^[a-z0-9_]{1,30}$'),
  step       smallint NOT NULL CHECK (step BETWEEN 1 AND 5),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, skill)
);

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['user_gear', 'certificates', 'skill_steps'] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', t || '_own', t);
    EXECUTE format('CREATE POLICY %I ON public.%I FOR ALL TO authenticated
      USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid())', t || '_own', t);
    EXECUTE format('REVOKE ALL ON public.%I FROM anon', t);
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON public.%I TO authenticated', t);
  END LOOP;
END $$;

NOTIFY pgrst, 'reload schema';
