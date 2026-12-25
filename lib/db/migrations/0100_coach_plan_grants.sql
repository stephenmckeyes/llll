-- ===========================================================================
-- 0100_coach_plan_grants.sql — a coach can let chosen clients preview a
-- PRIVATE plan on the coach's profile. A grant only works while the coaching
-- relationship is active, and stops when the plan is archived.
-- ===========================================================================

CREATE TABLE IF NOT EXISTS public.coach_plan_grants (
  plan_id        uuid NOT NULL REFERENCES public.coach_plans(id) ON DELETE CASCADE,
  client_user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  created_at     timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (plan_id, client_user_id)
);
CREATE INDEX IF NOT EXISTS coach_plan_grants_client_idx
  ON public.coach_plan_grants (client_user_id);
ALTER TABLE public.coach_plan_grants ENABLE ROW LEVEL SECURITY;

-- SECURITY DEFINER so the policies below don't recurse into each other.
CREATE OR REPLACE FUNCTION public._owns_coach_plan(p_plan_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM public.coach_plans p
                 WHERE p.id = p_plan_id AND p.coach_user_id = auth.uid());
$$;
CREATE OR REPLACE FUNCTION public._granted_coach_plan(p_plan_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.coach_plan_grants g
    JOIN public.coach_plans p ON p.id = g.plan_id
    JOIN public.coaching_relationships c
      ON c.coach_user_id = p.coach_user_id AND c.client_user_id = g.client_user_id
    WHERE g.plan_id = p_plan_id
      AND g.client_user_id = auth.uid()
      AND p.archived_at IS NULL
      AND c.status = 'active');
$$;
REVOKE ALL ON FUNCTION public._owns_coach_plan(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public._granted_coach_plan(uuid) FROM PUBLIC;
-- anon too: the policies run for signed-out readers of these tables.
GRANT EXECUTE ON FUNCTION public._owns_coach_plan(uuid) TO authenticated, anon;
GRANT EXECUTE ON FUNCTION public._granted_coach_plan(uuid) TO authenticated, anon;

DROP POLICY IF EXISTS coach_plan_grants_select ON public.coach_plan_grants;
CREATE POLICY coach_plan_grants_select ON public.coach_plan_grants FOR SELECT
  USING (client_user_id = auth.uid() OR public._owns_coach_plan(plan_id));
DROP POLICY IF EXISTS coach_plan_grants_insert ON public.coach_plan_grants;
CREATE POLICY coach_plan_grants_insert ON public.coach_plan_grants FOR INSERT
  WITH CHECK (
    public._owns_coach_plan(plan_id)
    AND EXISTS (SELECT 1 FROM public.coaching_relationships c
                WHERE c.coach_user_id = auth.uid()
                  AND c.client_user_id = coach_plan_grants.client_user_id
                  AND c.status = 'active')
  );
DROP POLICY IF EXISTS coach_plan_grants_delete ON public.coach_plan_grants;
CREATE POLICY coach_plan_grants_delete ON public.coach_plan_grants FOR DELETE
  USING (public._owns_coach_plan(plan_id));

DROP POLICY IF EXISTS coach_plans_granted_select ON public.coach_plans;
CREATE POLICY coach_plans_granted_select ON public.coach_plans FOR SELECT
  USING (public._granted_coach_plan(id));
DROP POLICY IF EXISTS coach_plan_activities_granted_select ON public.coach_plan_activities;
CREATE POLICY coach_plan_activities_granted_select ON public.coach_plan_activities FOR SELECT
  USING (public._granted_coach_plan(plan_id));

NOTIFY pgrst, 'reload schema';
