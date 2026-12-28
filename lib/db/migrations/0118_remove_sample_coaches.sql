-- 0118: remove the made-up coaches from 0078 (approved Dec 27). Matched on the
-- seed name AND seed email AND having no login, so no real person can match.
DELETE FROM public.profiles p
WHERE p.username ~ '^seedcoach[0-9]+$'
  AND p.email ~ '^coach[0-9]+@seed\.coach\.local$'
  AND NOT EXISTS (SELECT 1 FROM auth.users u WHERE u.id = p.id);
