-- 0128: where something happens, and one priority.

-- Typed words like "coffee shop", never a map pin or the phone's location. Only the owner sees
-- them: they're left out of everything shared with friends, groups and coaches.
ALTER TABLE public.activities ADD COLUMN IF NOT EXISTS place text;
ALTER TABLE public.activity_instances ADD COLUMN IF NOT EXISTS place text;
ALTER TABLE public.activities DROP CONSTRAINT IF EXISTS activities_place_length;
ALTER TABLE public.activities ADD CONSTRAINT activities_place_length CHECK (char_length(place) <= 120);
ALTER TABLE public.activity_instances DROP CONSTRAINT IF EXISTS activity_instances_place_length;
ALTER TABLE public.activity_instances ADD CONSTRAINT activity_instances_place_length CHECK (char_length(place) <= 120);

-- The one activity kept at the top of every day. On the profile, so there can only be one.
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS priority_activity_id uuid REFERENCES public.activities(id) ON DELETE SET NULL;
