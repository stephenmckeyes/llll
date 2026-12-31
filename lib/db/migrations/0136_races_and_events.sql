-- 0136: races and organized events (user, Dec 31). An adventure with an official website is
-- an event: its next day when that's known, and the distances it offers. Codes: lib/domain/races.ts.
-- Only adds: nothing that's there changes.

ALTER TABLE public.adventures DROP CONSTRAINT IF EXISTS adventures_category_check;
ALTER TABLE public.adventures ADD CONSTRAINT adventures_category_check CHECK (category IN (
  'hike', 'climb', 'run', 'bike', 'paddle', 'swim', 'ski', 'triathlon', 'downhill', 'surf', 'dive', 'skydive',
  'camp', 'wildlife', 'scenic', 'other'));

ALTER TABLE public.adventures
  ADD COLUMN IF NOT EXISTS event_url text CHECK (event_url ~ '^https://[^\s<>"]+$' AND char_length(event_url) <= 300),
  ADD COLUMN IF NOT EXISTS event_on date,
  ADD COLUMN IF NOT EXISTS races text[] NOT NULL DEFAULT '{}' CHECK (races <@ ARRAY[
    '5k', '10k', 'half', 'marathon', '50k', '50mi', '100k', '100mi',
    'tri_sprint', 'tri_olympic', 'tri_half', 'tri_full']::text[]);
