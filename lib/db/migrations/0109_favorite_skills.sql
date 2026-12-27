-- 0109: skills a person keeps at the top of /levels, in the order they were
-- starred. Keys are checked in the app (lib/domain/levels.ts); unknown ones
-- are ignored on read, so adding or renaming a skill needs no migration.
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS favorite_skills text[] NOT NULL DEFAULT '{}';
ALTER TABLE public.profiles DROP CONSTRAINT IF EXISTS profiles_favorite_skills_size;
ALTER TABLE public.profiles
  ADD CONSTRAINT profiles_favorite_skills_size CHECK (cardinality(favorite_skills) <= 50);
NOTIFY pgrst, 'reload schema';
