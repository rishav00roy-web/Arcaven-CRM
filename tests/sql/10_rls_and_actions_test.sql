-- Tests for the migrations: access rules, status logging, mark buttons, invoices.
-- Run with scripts/test-db.sh. Any failed check stops the run with an error.

\set ON_ERROR_STOP on
\set QUIET on

-- Test users ---------------------------------------------------------------
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000000a', 'a@arcaven.test'),
  ('00000000-0000-0000-0000-00000000000b', 'b@arcaven.test'),
  ('00000000-0000-0000-0000-00000000000c', 'stranger@evil.test');

insert into public.team_members (id, full_name, email) values
  ('00000000-0000-0000-0000-00000000000a', 'Member A', 'a@arcaven.test'),
  ('00000000-0000-0000-0000-00000000000b', 'Member B', 'b@arcaven.test');

-- Small helpers so each block can "log in" as someone.
create function pg_temp.login(uid text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', uid, false);
  execute 'set role authenticated';
end $$;

create function pg_temp.check(ok boolean, what text) returns void language plpgsql as $$
begin
  if ok is not true then raise exception 'FAILED: %', what; end if;
  raise notice 'ok - %', what;
end $$;

\set QUIET off
\echo '--- Member A: add and see clients'
select pg_temp.login('00000000-0000-0000-0000-00000000000a');

do $$
begin
  insert into public.clients (id, name, email, owner_id) values
    ('10000000-0000-0000-0000-000000000001', 'Acme Store', 'hello@acme.test', '00000000-0000-0000-0000-00000000000a'),
    ('10000000-0000-0000-0000-000000000002', 'Beta Shop',  null,             null),
    ('10000000-0000-0000-0000-000000000003', 'Gamma Co',   null,             null),
    ('10000000-0000-0000-0000-000000000004', 'Delta Ltd',  null,             null);
  perform pg_temp.check((select count(*) from public.clients) = 4, 'member sees the 4 clients they added');
  perform pg_temp.check(
    (select created_by from public.clients where name = 'Acme Store') = '00000000-0000-0000-0000-00000000000a',
    'created_by is filled in automatically');
end $$;

\echo '--- Bad data is rejected'
do $$
begin
  begin
    insert into public.clients (name, email) values ('Bad email', 'not-an-email');
    perform pg_temp.check(false, 'invalid email rejected');
  exception when check_violation then
    perform pg_temp.check(true, 'invalid email rejected');
  end;
  begin
    insert into public.clients (name) values ('   ');
    perform pg_temp.check(false, 'blank name rejected');
  exception when check_violation then
    perform pg_temp.check(true, 'blank name rejected');
  end;
end $$;

\echo '--- Status changes are logged as the person who made them'
do $$
declare n int;
begin
  update public.clients set status = 'in_talks' where id = '10000000-0000-0000-0000-000000000003';
  select count(*) into n from public.activities
   where client_id = '10000000-0000-0000-0000-000000000003'
     and note = 'Status: Not emailed → In talks'
     and author_id = '00000000-0000-0000-0000-00000000000a';
  perform pg_temp.check(n = 1, 'status change adds one activity entry by the editor');

  update public.clients set phone = '+91 99999 00000' where id = '10000000-0000-0000-0000-000000000003';
  select count(*) into n from public.activities where client_id = '10000000-0000-0000-0000-000000000003';
  perform pg_temp.check(n = 1, 'editing other fields does not add status entries');
end $$;

\echo '--- Mark emailed / Mark replied'
do $$
declare c public.clients; n int;
begin
  -- Not emailed -> Email sent
  c := public.mark_emailed('10000000-0000-0000-0000-000000000001');
  perform pg_temp.check(c.status = 'email_sent', 'mark_emailed moves Not emailed to Email sent');
  perform pg_temp.check(c.emailed_on = public.today_ist(), 'mark_emailed sets emailed_on to today (IST)');
  select count(*) into n from public.activities where client_id = c.id;
  perform pg_temp.check(n = 1, 'mark_emailed adds exactly one activity entry (no duplicate status entry)');
  perform pg_temp.check(
    (select note from public.activities where client_id = c.id) = 'Marked as emailed (status: Not emailed → Email sent)',
    'mark_emailed note mentions the status change');

  -- In talks stays In talks
  c := public.mark_emailed('10000000-0000-0000-0000-000000000003');
  perform pg_temp.check(c.status = 'in_talks', 'mark_emailed keeps a client who is already In talks');
  perform pg_temp.check(c.emailed_on = public.today_ist(), 'mark_emailed still records the date');
  perform pg_temp.check(
    exists (select 1 from public.activities where client_id = c.id and note = 'Marked as emailed'),
    'mark_emailed logs a plain entry when status does not change');

  -- Email sent -> Replied
  c := public.mark_replied('10000000-0000-0000-0000-000000000001');
  perform pg_temp.check(c.status = 'replied' and c.replied_on = public.today_ist(), 'mark_replied moves Email sent to Replied and sets the date');
  select count(*) into n from public.activities where client_id = c.id;
  perform pg_temp.check(n = 2, 'mark_replied adds exactly one more entry');

  -- Lost stays Lost
  update public.clients set status = 'lost' where id = '10000000-0000-0000-0000-000000000004';
  c := public.mark_replied('10000000-0000-0000-0000-000000000004');
  perform pg_temp.check(c.status = 'lost', 'mark_replied keeps a Lost client as Lost');

  -- The skip flag does not leak into later updates in the same transaction
  update public.clients set status = 'won' where id = '10000000-0000-0000-0000-000000000004';
  perform pg_temp.check(
    exists (select 1 from public.activities where client_id = '10000000-0000-0000-0000-000000000004' and note = 'Status: Lost → Won'),
    'status logging is back on after a mark_* call');
end $$;

\echo '--- Activities: written as yourself, edited only by the author'
do $$
declare n int;
begin
  insert into public.activities (client_id, note) values ('10000000-0000-0000-0000-000000000002', 'Note by A');
  begin
    insert into public.activities (client_id, author_id, note)
    values ('10000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-00000000000b', 'Pretending to be B');
    perform pg_temp.check(false, 'cannot write a note as someone else');
  exception when insufficient_privilege then
    perform pg_temp.check(true, 'cannot write a note as someone else');
  end;
end $$;

select pg_temp.login('00000000-0000-0000-0000-00000000000b');
do $$
declare n int;
begin
  delete from public.activities where note = 'Note by A';
  get diagnostics n = row_count;
  perform pg_temp.check(n = 0, 'member B cannot delete member A''s note');
  update public.activities set note = 'changed' where note = 'Note by A';
  get diagnostics n = row_count;
  perform pg_temp.check(n = 0, 'member B cannot edit member A''s note');
  perform pg_temp.check((select count(*) from public.clients) = 4, 'member B sees all clients');
  update public.clients set follow_up_on = public.today_ist() + 3 where id = '10000000-0000-0000-0000-000000000001';
  get diagnostics n = row_count;
  perform pg_temp.check(n = 1, 'member B can edit a client added by A');
end $$;

select pg_temp.login('00000000-0000-0000-0000-00000000000a');
do $$
declare n int;
begin
  delete from public.activities where note = 'Note by A';
  get diagnostics n = row_count;
  perform pg_temp.check(n = 1, 'member A can delete their own note');
end $$;

\echo '--- Team list cannot be changed from the app'
do $$
begin
  begin
    insert into public.team_members (id, full_name, email)
    values ('00000000-0000-0000-0000-00000000000c', 'Sneaky', 'stranger@evil.test');
    perform pg_temp.check(false, 'members cannot add people to the team');
  exception when insufficient_privilege then
    perform pg_temp.check(true, 'members cannot add people to the team');
  end;
  perform pg_temp.check((select count(*) from public.team_members) = 2, 'members can see the team list');
end $$;

\echo '--- Invoices'
do $$
begin
  insert into public.invoices (id, client_id, invoice_number, invoice_date, amount_inr, file_path, file_name, file_size)
  values ('20000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001', 'ARC-001',
          public.today_ist(), 12500.50,
          '10000000-0000-0000-0000-000000000001/20000000-0000-0000-0000-000000000001.pdf', 'inv.pdf', 1000);
  perform pg_temp.check((select amount_inr from public.invoices) = 12500.50, 'invoice amount kept exactly (paise)');

  begin
    insert into public.invoices (client_id, invoice_number, invoice_date, amount_inr)
    values ('10000000-0000-0000-0000-000000000002', ' arc-001 ', public.today_ist(), 1);
    perform pg_temp.check(false, 'invoice numbers are unique ignoring case and spaces');
  exception when unique_violation then
    perform pg_temp.check(true, 'invoice numbers are unique ignoring case and spaces');
  end;

  begin
    insert into public.invoices (client_id, invoice_number, invoice_date, amount_inr, file_path)
    values ('10000000-0000-0000-0000-000000000002', 'ARC-002', public.today_ist(), 1,
            '10000000-0000-0000-0000-000000000001/other.pdf');
    perform pg_temp.check(false, 'invoice file must sit in its own client''s folder');
  exception when check_violation then
    perform pg_temp.check(true, 'invoice file must sit in its own client''s folder');
  end;

  begin
    insert into public.invoices (client_id, invoice_number, invoice_date, amount_inr)
    values ('10000000-0000-0000-0000-000000000002', 'ARC-003', public.today_ist(), -5);
    perform pg_temp.check(false, 'negative amounts rejected');
  exception when check_violation then
    perform pg_temp.check(true, 'negative amounts rejected');
  end;

  begin
    delete from public.clients where id = '10000000-0000-0000-0000-000000000001';
    perform pg_temp.check(false, 'a client with invoices cannot be deleted');
  exception when foreign_key_violation then
    perform pg_temp.check(true, 'a client with invoices cannot be deleted');
  end;

  delete from public.clients where id = '10000000-0000-0000-0000-000000000002';
  perform pg_temp.check(
    not exists (select 1 from public.activities where client_id = '10000000-0000-0000-0000-000000000002'),
    'deleting a client without invoices also removes its activity entries');
end $$;

\echo '--- Invoice files (storage)'
do $$
begin
  insert into storage.objects (bucket_id, name)
  values ('invoices', '10000000-0000-0000-0000-000000000001/20000000-0000-0000-0000-000000000001.pdf');
  perform pg_temp.check(true, 'member can upload a PDF');
  begin
    insert into storage.objects (bucket_id, name) values ('invoices', 'x/evil.exe');
    perform pg_temp.check(false, 'non-PDF names are refused');
  exception when insufficient_privilege then
    perform pg_temp.check(true, 'non-PDF names are refused');
  end;
end $$;

reset role;
do $$
begin
  perform pg_temp.check(
    (select public = false and file_size_limit = 5242880 and allowed_mime_types = array['application/pdf']
       from storage.buckets where id = 'invoices'),
    'invoices bucket is private, 5 MB, PDF only');
end $$;

\echo '--- A stranger with a login but not on the team sees and changes nothing'
select pg_temp.login('00000000-0000-0000-0000-00000000000c');
do $$
declare n int;
begin
  perform pg_temp.check((select count(*) from public.clients) = 0, 'stranger sees no clients');
  perform pg_temp.check((select count(*) from public.activities) = 0, 'stranger sees no activities');
  perform pg_temp.check((select count(*) from public.invoices) = 0, 'stranger sees no invoices');
  perform pg_temp.check((select count(*) from public.team_members) = 0, 'stranger sees no team list');
  perform pg_temp.check((select count(*) from storage.objects where bucket_id = 'invoices') = 0, 'stranger sees no invoice files');

  update public.clients set name = 'hacked';
  get diagnostics n = row_count;
  perform pg_temp.check(n = 0, 'stranger cannot edit clients');
  delete from public.clients;
  get diagnostics n = row_count;
  perform pg_temp.check(n = 0, 'stranger cannot delete clients');

  begin
    insert into public.clients (name) values ('Spam');
    perform pg_temp.check(false, 'stranger cannot add clients');
  exception when insufficient_privilege then
    perform pg_temp.check(true, 'stranger cannot add clients');
  end;

  begin
    perform public.mark_emailed('10000000-0000-0000-0000-000000000001');
    perform pg_temp.check(false, 'stranger cannot use Mark emailed');
  exception when no_data_found then
    perform pg_temp.check(true, 'stranger cannot use Mark emailed');
  end;

  begin
    insert into storage.objects (bucket_id, name) values ('invoices', 'x/y.pdf');
    perform pg_temp.check(false, 'stranger cannot upload invoice files');
  exception when insufficient_privilege then
    perform pg_temp.check(true, 'stranger cannot upload invoice files');
  end;
end $$;

\echo '--- Logged-out visitors (anon) get nothing'
reset role;
select set_config('request.jwt.claim.sub', '', false);
set role anon;
do $$
begin
  begin
    perform count(*) from public.clients;
    perform pg_temp.check(false, 'anon cannot read clients');
  exception when insufficient_privilege then
    perform pg_temp.check(true, 'anon cannot read clients');
  end;
  begin
    perform public.mark_emailed('10000000-0000-0000-0000-000000000001');
    perform pg_temp.check(false, 'anon cannot call mark_emailed');
  exception when insufficient_privilege then
    perform pg_temp.check(true, 'anon cannot call mark_emailed');
  end;
  begin
    perform public.is_team_member();
    perform pg_temp.check(false, 'anon cannot call is_team_member');
  exception when insufficient_privilege then
    perform pg_temp.check(true, 'anon cannot call is_team_member');
  end;
end $$;
reset role;

\echo 'ALL DATABASE TESTS PASSED'
