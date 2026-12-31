-- 1. What someone is getting ready for: an adventure from the list or anything in their own words.
--    `plan` = the kind, how big it is and where they started (lib/domain/mission.ts), so the long
--    days can be laid out again when the date moves. `steps` = easier adventures on the way.
--    Takes the place of adventure_roads. Private.
-- 2. `activities.mission_id`: what they do each week for it.
-- 3. `activity_instances.workout`: that one day's own workout. Null = the activity's, if it has one.
CREATE TABLE IF NOT EXISTS public.missions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES public.profiles(id) ON DELETE CASCADE,
  name text NOT NULL CHECK (length(btrim(name)) BETWEEN 1 AND 120),
  adventure_id uuid REFERENCES public.adventures(id) ON DELETE SET NULL,
  target_date date,
  plan jsonb,
  steps uuid[] NOT NULL DEFAULT '{}' CHECK (cardinality(steps) <= 10),
  done_on date,
  archived_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS missions_user_idx ON public.missions (user_id, created_at);

ALTER TABLE public.missions ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS missions_own ON public.missions;
CREATE POLICY missions_own ON public.missions FOR ALL TO authenticated
  USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());
REVOKE ALL ON public.missions FROM anon, public;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.missions TO authenticated;

ALTER TABLE public.activities
  ADD COLUMN IF NOT EXISTS mission_id uuid REFERENCES public.missions(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS activities_mission_idx ON public.activities (mission_id) WHERE mission_id IS NOT NULL;

ALTER TABLE public.activity_instances ADD COLUMN IF NOT EXISTS workout jsonb;
