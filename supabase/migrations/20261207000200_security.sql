-- Arcaven CRM: who can see and change what (Row Level Security).
--
-- Rule: a signed-in user gets in only if their id is in public.team_members.
-- Someone who somehow gets a login (for example if public signup were switched
-- on by mistake) but is not on that list sees nothing and can change nothing.
-- Logged-out visitors (the "anon" role) get no access at all.

-- ---------------------------------------------------------------------------
-- is_team_member(): runs with the owner's rights so it can read team_members
-- without running into team_members' own RLS rules.
-- ---------------------------------------------------------------------------

create or replace function public.is_team_member()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.team_members where id = (select auth.uid())
  );
$$;

-- ---------------------------------------------------------------------------
-- Table privileges. RLS decides which rows; these decide which actions.
-- ---------------------------------------------------------------------------

revoke all on public.team_members, public.clients, public.activities, public.invoices from anon;
revoke all on public.team_members, public.clients, public.activities, public.invoices from authenticated;

grant select on public.team_members to authenticated;
grant select, insert, update, delete on public.clients    to authenticated;
grant select, insert, update, delete on public.activities to authenticated;
grant select, insert, update, delete on public.invoices   to authenticated;

-- Functions: nobody but signed-in users may call them.
revoke execute on function public.is_team_member()                     from public, anon;
revoke execute on function public.today_ist()                          from public, anon;
revoke execute on function public.status_label(public.client_status)  from public, anon;
revoke execute on function public.set_updated_at()                     from public, anon;
grant  execute on function public.is_team_member()                     to authenticated;
grant  execute on function public.today_ist()                          to authenticated;
grant  execute on function public.status_label(public.client_status)  to authenticated;

-- ---------------------------------------------------------------------------
-- Turn on RLS everywhere
-- ---------------------------------------------------------------------------

alter table public.team_members enable row level security;
alter table public.clients      enable row level security;
alter table public.activities   enable row level security;
alter table public.invoices     enable row level security;

-- ---------------------------------------------------------------------------
-- team_members: members can see the team list (for the Owner dropdown).
-- No insert/update/delete policies, so the app can never change it.
-- ---------------------------------------------------------------------------

create policy "Team can view team members"
  on public.team_members for select
  to authenticated
  using ((select public.is_team_member()));

-- ---------------------------------------------------------------------------
-- clients: every team member can view and edit every client.
-- ---------------------------------------------------------------------------

create policy "Team can view clients"
  on public.clients for select
  to authenticated
  using ((select public.is_team_member()));

create policy "Team can add clients"
  on public.clients for insert
  to authenticated
  with check ((select public.is_team_member()));

create policy "Team can edit clients"
  on public.clients for update
  to authenticated
  using ((select public.is_team_member()))
  with check ((select public.is_team_member()));

create policy "Team can delete clients"
  on public.clients for delete
  to authenticated
  using ((select public.is_team_member()));

-- ---------------------------------------------------------------------------
-- activities: everyone sees all notes; a note is always written as yourself;
-- only the author can edit or delete their own note.
-- ---------------------------------------------------------------------------

create policy "Team can view activities"
  on public.activities for select
  to authenticated
  using ((select public.is_team_member()));

create policy "Team can add activities as themselves"
  on public.activities for insert
  to authenticated
  with check (
    (select public.is_team_member())
    and author_id = (select auth.uid())
  );

create policy "Authors can edit their own activities"
  on public.activities for update
  to authenticated
  using ((select public.is_team_member()) and author_id = (select auth.uid()))
  with check ((select public.is_team_member()) and author_id = (select auth.uid()));

create policy "Authors can delete their own activities"
  on public.activities for delete
  to authenticated
  using ((select public.is_team_member()) and author_id = (select auth.uid()));

-- ---------------------------------------------------------------------------
-- invoices: every team member can view and edit every invoice.
-- ---------------------------------------------------------------------------

create policy "Team can view invoices"
  on public.invoices for select
  to authenticated
  using ((select public.is_team_member()));

create policy "Team can add invoices"
  on public.invoices for insert
  to authenticated
  with check ((select public.is_team_member()));

create policy "Team can edit invoices"
  on public.invoices for update
  to authenticated
  using ((select public.is_team_member()))
  with check ((select public.is_team_member()));

create policy "Team can delete invoices"
  on public.invoices for delete
  to authenticated
  using ((select public.is_team_member()));
