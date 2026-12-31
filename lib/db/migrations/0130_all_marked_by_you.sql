-- 0130: everything you add is marked done by you (asked for Dec 30). The choice is gone
-- from the form, so what was set to complete itself goes back to being marked. Events
-- brought in from another calendar (import_uid) still complete themselves.
UPDATE activities
SET completion_mode = 'mark', auto_resolve = false
WHERE import_uid IS NULL
  AND (completion_mode IS DISTINCT FROM 'mark' OR auto_resolve);
