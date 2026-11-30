-- 0092 — structured completions: Form-type and Workout activities.
--
-- An activity can now say what completing it LOOKS like:
--   entry_kind NULL       — the classic one-tap Complete (unchanged)
--   entry_kind 'form'     — completing = filling a small user-defined form
--                           (entry_schema = { fields: [...] })
--   entry_kind 'workout'  — completing = a guided session: exercises ×
--                           sets × reps/weight with a rest timer
--                           (entry_schema = { exercises: [...], unit })
--
-- What was logged lives on the completion itself (completions.entry), with
-- a SNAPSHOT of the schema/plan used — so editing the activity's form later
-- never invalidates past answers, and field/exercise ids stay stable across
-- edits so history can be charted. Shapes are validated in the app
-- (lib/domain/entries.ts); the DB only guards the kind.
--
-- RLS: both tables already have owner-only FOR ALL policies
-- (activities_self, completions_self), which cover the new columns.

ALTER TABLE public.activities
  ADD COLUMN IF NOT EXISTS entry_kind text,
  ADD COLUMN IF NOT EXISTS entry_schema jsonb;

ALTER TABLE public.activities
  DROP CONSTRAINT IF EXISTS activities_entry_kind_valid;
ALTER TABLE public.activities
  ADD CONSTRAINT activities_entry_kind_valid
  CHECK (entry_kind IS NULL OR entry_kind IN ('form', 'workout'));

ALTER TABLE public.completions
  ADD COLUMN IF NOT EXISTS entry jsonb;

NOTIFY pgrst, 'reload schema';
