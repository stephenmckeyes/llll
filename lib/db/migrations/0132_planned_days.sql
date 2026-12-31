-- Which days have been planned, so Review only offers to plan one that hasn't been.
-- It sits with the day's note: one row per person and day. A row can now be without a note.
ALTER TABLE public.day_notes ALTER COLUMN better DROP NOT NULL;
ALTER TABLE public.day_notes ADD COLUMN IF NOT EXISTS planned_at timestamptz;
