-- 0139: a coach can take their own card down. Chats, clients and plans stay; listing
-- again later goes through review like the first time. Changes no existing rows.

DROP POLICY IF EXISTS coach_profiles_delete_own ON public.coach_profiles;
CREATE POLICY coach_profiles_delete_own ON public.coach_profiles
  FOR DELETE TO authenticated USING (user_id = (SELECT auth.uid()));
GRANT DELETE ON public.coach_profiles TO authenticated;

NOTIFY pgrst, 'reload schema';
