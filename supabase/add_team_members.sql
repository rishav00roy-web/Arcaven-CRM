-- Add the team to the CRM.
--
-- 1. First create each person's login in Supabase:
--    Authentication → Users → Add user → Create new user
--    (type their email and a password, tick "Auto Confirm User").
-- 2. Then edit the names and emails below and run this whole file in
--    Supabase → SQL Editor.
--
-- Only people listed in team_members can see anything in the CRM.
-- Run it again any time; it updates names and skips people already added.

insert into public.team_members (id, full_name, email)
select u.id, t.full_name, lower(u.email)
from (
  values
    ('Rishav',       'rishav@arcaven.solutions'),
    ('Alim Mavani',  'alim@arcaven.solutions'),
    ('Team member 3', 'person3@arcaven.solutions'),
    ('Team member 4', 'person4@arcaven.solutions')
) as t (full_name, email)
join auth.users u on lower(u.email) = lower(t.email)
on conflict (id) do update
  set full_name = excluded.full_name,
      email     = excluded.email;

-- Check the result. Anyone missing here has no login yet, or a typo in the email.
select full_name, email from public.team_members order by full_name;

-- To remove someone's access later (their past notes stay, without an author):
--   delete from public.team_members where email = 'person@example.com';
-- and also delete or ban their login under Authentication → Users.
