-- Arcaven CRM: status history and the "Mark emailed" / "Mark replied" buttons.

-- ---------------------------------------------------------------------------
-- Every status change (board drag, dropdown, CSV edit...) adds an activity
-- entry like "Status: Email sent → Replied", written as the person who made it.
--
-- mark_emailed / mark_replied write their own, clearer entry, so they switch
-- this off for their own transaction with the app.skip_status_log setting.
-- ---------------------------------------------------------------------------

create or replace function public.log_client_status_change()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if new.status is distinct from old.status
     and coalesce(current_setting('app.skip_status_log', true), '') <> 'on' then
    insert into public.activities (client_id, author_id, note)
    values (
      new.id,
      auth.uid(),
      'Status: ' || public.status_label(old.status) || ' → ' || public.status_label(new.status)
    );
  end if;
  return new;
end;
$$;

revoke execute on function public.log_client_status_change() from public, anon;

create trigger clients_log_status_change
  after update of status on public.clients
  for each row execute function public.log_client_status_change();

-- ---------------------------------------------------------------------------
-- mark_emailed(client_id)
--   * sets emailed_on to today (India time)
--   * moves status to "Email sent" only if it is still "Not emailed"
--     (a client already further along keeps their status)
--   * adds one activity entry
-- Runs as the calling user, so the normal RLS rules apply.
-- ---------------------------------------------------------------------------

create or replace function public.mark_emailed(p_client_id uuid)
returns public.clients
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_old    public.client_status;
  v_client public.clients;
  v_note   text := 'Marked as emailed';
begin
  select status into v_old from public.clients where id = p_client_id for update;
  if not found then
    raise exception 'Client not found' using errcode = 'P0002';
  end if;

  perform set_config('app.skip_status_log', 'on', true);

  update public.clients
     set emailed_on = public.today_ist(),
         status = case when status = 'not_emailed'
                       then 'email_sent'::public.client_status
                       else status end
   where id = p_client_id
  returning * into v_client;

  perform set_config('app.skip_status_log', 'off', true);

  if v_client.status is distinct from v_old then
    v_note := v_note || ' (status: ' || public.status_label(v_old)
                     || ' → ' || public.status_label(v_client.status) || ')';
  end if;

  insert into public.activities (client_id, author_id, note)
  values (p_client_id, auth.uid(), v_note);

  return v_client;
end;
$$;

-- ---------------------------------------------------------------------------
-- mark_replied(client_id)
--   * sets replied_on to today (India time)
--   * moves status to "Replied" only if it is "Not emailed" or "Email sent"
--   * adds one activity entry
-- ---------------------------------------------------------------------------

create or replace function public.mark_replied(p_client_id uuid)
returns public.clients
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_old    public.client_status;
  v_client public.clients;
  v_note   text := 'Marked as replied';
begin
  select status into v_old from public.clients where id = p_client_id for update;
  if not found then
    raise exception 'Client not found' using errcode = 'P0002';
  end if;

  perform set_config('app.skip_status_log', 'on', true);

  update public.clients
     set replied_on = public.today_ist(),
         status = case when status in ('not_emailed', 'email_sent')
                       then 'replied'::public.client_status
                       else status end
   where id = p_client_id
  returning * into v_client;

  perform set_config('app.skip_status_log', 'off', true);

  if v_client.status is distinct from v_old then
    v_note := v_note || ' (status: ' || public.status_label(v_old)
                     || ' → ' || public.status_label(v_client.status) || ')';
  end if;

  insert into public.activities (client_id, author_id, note)
  values (p_client_id, auth.uid(), v_note);

  return v_client;
end;
$$;

revoke execute on function public.mark_emailed(uuid) from public, anon;
revoke execute on function public.mark_replied(uuid) from public, anon;
grant  execute on function public.mark_emailed(uuid) to authenticated;
grant  execute on function public.mark_replied(uuid) to authenticated;
