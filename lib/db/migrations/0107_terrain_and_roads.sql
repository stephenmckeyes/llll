-- ===========================================================================
-- 0107_terrain_and_roads.sql — terrain challenges + "Road to ___".
--
--   adventure_terrain_checks  — one per person per adventure, only by people who
--                               did it. Re-checking replaces your own.
--   adventure_terrain_settled — an admin's answer. Replaces every earlier check;
--                               later checks that differ reopen it (worked out in
--                               lib/domain/terrain.ts).
--   terrain_experience        — "I've done this elsewhere", private to you.
--   adventure_roads           — a road you started: the goal + its steps, private.
--
-- Terrain is {scramble, exposure, river, snow, altitude}, each 0–3 and all
-- required, so "none" is always a real answer. No row at all = not checked.
-- ===========================================================================

CREATE OR REPLACE FUNCTION public.is_terrain(t jsonb)
RETURNS boolean
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT coalesce(
    jsonb_typeof(t) = 'object'
    AND t ?& ARRAY['scramble','exposure','river','snow','altitude']
    AND (t - ARRAY['scramble','exposure','river','snow','altitude']) = '{}'::jsonb
    AND t->'scramble' IN ('0','1','2','3') AND t->'exposure' IN ('0','1','2','3')
    AND t->'river'    IN ('0','1','2','3') AND t->'snow'     IN ('0','1','2','3')
    AND t->'altitude' IN ('0','1','2','3'), false);
$$;

CREATE TABLE IF NOT EXISTS public.adventure_terrain_checks (
  adventure_id uuid NOT NULL REFERENCES public.adventures(id) ON DELETE CASCADE,
  user_id      uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  terrain      jsonb NOT NULL CHECK (public.is_terrain(terrain)),
  note         text CHECK (note IS NULL OR char_length(note) <= 500),
  checked_at   timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (adventure_id, user_id)
);
ALTER TABLE public.adventure_terrain_checks ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS terrain_checks_select ON public.adventure_terrain_checks;
CREATE POLICY terrain_checks_select ON public.adventure_terrain_checks FOR SELECT
  USING (user_id = auth.uid() OR public.is_platform_admin());
DROP POLICY IF EXISTS terrain_checks_delete ON public.adventure_terrain_checks;
CREATE POLICY terrain_checks_delete ON public.adventure_terrain_checks FOR DELETE
  USING (user_id = auth.uid() OR public.is_platform_admin());

CREATE TABLE IF NOT EXISTS public.adventure_terrain_settled (
  adventure_id uuid PRIMARY KEY REFERENCES public.adventures(id) ON DELETE CASCADE,
  terrain      jsonb NOT NULL CHECK (public.is_terrain(terrain)),
  settled_by   uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  settled_at   timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.adventure_terrain_settled ENABLE ROW LEVEL SECURITY; -- RPC only

CREATE TABLE IF NOT EXISTS public.terrain_experience (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  terrain jsonb NOT NULL CHECK (public.is_terrain(terrain))
);
ALTER TABLE public.terrain_experience ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS terrain_experience_own ON public.terrain_experience;
CREATE POLICY terrain_experience_own ON public.terrain_experience FOR ALL
  USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());

CREATE TABLE IF NOT EXISTS public.adventure_roads (
  user_id      uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  adventure_id uuid NOT NULL REFERENCES public.adventures(id) ON DELETE CASCADE,
  steps        uuid[] NOT NULL DEFAULT '{}' CHECK (cardinality(steps) <= 10),
  created_at   timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, adventure_id)
);
ALTER TABLE public.adventure_roads ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS adventure_roads_own ON public.adventure_roads;
CREATE POLICY adventure_roads_own ON public.adventure_roads FOR ALL
  USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());

-- Check the terrain of something you've done. An admin can `p_settle` instead,
-- which needs no completion.
CREATE OR REPLACE FUNCTION public.check_adventure_terrain(
  p_adventure_id uuid, p_terrain jsonb, p_note text DEFAULT NULL, p_settle boolean DEFAULT false)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Not signed in'; END IF;
  IF NOT EXISTS (SELECT 1 FROM adventures WHERE id = p_adventure_id AND status = 'approved') THEN
    RAISE EXCEPTION 'Adventure not found';
  END IF;
  IF p_settle THEN
    IF NOT is_platform_admin() THEN RAISE EXCEPTION 'Admins only'; END IF;
    INSERT INTO adventure_terrain_settled (adventure_id, terrain, settled_by, settled_at)
    VALUES (p_adventure_id, p_terrain, auth.uid(), clock_timestamp())
    ON CONFLICT (adventure_id) DO UPDATE
      SET terrain = EXCLUDED.terrain, settled_by = EXCLUDED.settled_by, settled_at = EXCLUDED.settled_at;
    RETURN;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM adventure_completions
                 WHERE adventure_id = p_adventure_id AND user_id = auth.uid()) THEN
    RAISE EXCEPTION 'Only people who have done it can check its terrain';
  END IF;
  INSERT INTO adventure_terrain_checks (adventure_id, user_id, terrain, note, checked_at)
  VALUES (p_adventure_id, auth.uid(), p_terrain, nullif(trim(p_note), ''), clock_timestamp())
  ON CONFLICT (adventure_id, user_id) DO UPDATE
    SET terrain = EXCLUDED.terrain, note = EXCLUDED.note, checked_at = EXCLUDED.checked_at;
END;
$$;
REVOKE ALL ON FUNCTION public.check_adventure_terrain(uuid, jsonb, text, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.check_adventure_terrain(uuid, jsonb, text, boolean) TO authenticated;

-- Every answer on approved adventures. Names and notes go to admins only.
CREATE OR REPLACE FUNCTION public.get_adventure_terrain()
RETURNS TABLE (adventure_id uuid, terrain jsonb, at timestamptz, settled boolean,
               mine boolean, name text, note text)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT s.adventure_id, s.terrain, s.settled_at, true, false, NULL::text, NULL::text
  FROM adventure_terrain_settled s JOIN adventures a ON a.id = s.adventure_id
  WHERE auth.uid() IS NOT NULL AND a.status = 'approved'
  UNION ALL
  SELECT c.adventure_id, c.terrain, c.checked_at, false, c.user_id = auth.uid(),
         CASE WHEN is_platform_admin() THEN coalesce(p.display_name, '@' || p.username, 'Someone') END,
         CASE WHEN is_platform_admin() OR c.user_id = auth.uid() THEN c.note END
  FROM adventure_terrain_checks c
  JOIN adventures a ON a.id = c.adventure_id
  LEFT JOIN profiles p ON p.id = c.user_id
  WHERE auth.uid() IS NOT NULL AND a.status = 'approved';
$$;
REVOKE ALL ON FUNCTION public.get_adventure_terrain() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_adventure_terrain() TO authenticated;

NOTIFY pgrst, 'reload schema';
