-- Arcaven CRM: tables, types and indexes.
-- Run the files in supabase/migrations in name order (the Supabase CLI does this for you).

-- ---------------------------------------------------------------------------
-- Types
-- ---------------------------------------------------------------------------

-- The order here is the pipeline order. It is used for sorting and for the
-- "only move forward" rule in mark_emailed / mark_replied.
create type public.client_status as enum (
  'not_emailed',
  'email_sent',
  'replied',
  'in_talks',
  'won',
  'lost'
);

create type public.invoice_status as enum ('unpaid', 'paid');

-- ---------------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------------

-- "Today" for the team is today in India, not today in UTC.
create or replace function public.today_ist()
returns date
language sql
stable
set search_path = ''
as $$
  select (now() at time zone 'Asia/Kolkata')::date;
$$;

create or replace function public.status_label(s public.client_status)
returns text
language sql
immutable
set search_path = ''
as $$
  select case s
    when 'not_emailed' then 'Not emailed'
    when 'email_sent'  then 'Email sent'
    when 'replied'     then 'Replied'
    when 'in_talks'    then 'In talks'
    when 'won'         then 'Won'
    when 'lost'        then 'Lost'
  end;
$$;

create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- Team members: the 4 people allowed into the CRM.
-- Rows are added by hand in the Supabase SQL editor (see README). The app
-- cannot add, change or remove rows here.
-- ---------------------------------------------------------------------------

create table public.team_members (
  id         uuid primary key references auth.users (id) on delete cascade,
  full_name  text not null check (char_length(btrim(full_name)) between 1 and 100),
  email      text not null unique,
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Clients
-- ---------------------------------------------------------------------------

create table public.clients (
  id             uuid primary key default gen_random_uuid(),
  name           text not null check (char_length(btrim(name)) between 1 and 200),
  contact_person text check (contact_person is null or char_length(contact_person) <= 200),
  email          text check (
                   email is null
                   or (char_length(email) <= 320 and email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$')
                 ),
  phone          text check (phone is null or char_length(phone) <= 50),
  status         public.client_status not null default 'not_emailed',
  owner_id       uuid references public.team_members (id) on delete set null,
  emailed_on     date,
  replied_on     date,
  follow_up_on   date,
  created_by     uuid references public.team_members (id) on delete set null default auth.uid(),
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);

create index clients_status_idx       on public.clients (status);
create index clients_follow_up_on_idx on public.clients (follow_up_on);
create index clients_owner_id_idx     on public.clients (owner_id);
create index clients_lower_name_idx   on public.clients (lower(name));
create index clients_lower_email_idx  on public.clients (lower(email));

create trigger clients_set_updated_at
  before update on public.clients
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- Activities: the timeline on each client.
-- ---------------------------------------------------------------------------

create table public.activities (
  id          uuid primary key default gen_random_uuid(),
  client_id   uuid not null references public.clients (id) on delete cascade,
  author_id   uuid references public.team_members (id) on delete set null default auth.uid(),
  occurred_on date not null default public.today_ist(),
  note        text not null check (char_length(btrim(note)) between 1 and 5000),
  created_at  timestamptz not null default now()
);

create index activities_client_idx on public.activities (client_id, occurred_on desc, created_at desc);
create index activities_author_idx on public.activities (author_id);

-- ---------------------------------------------------------------------------
-- Invoices
-- A client with invoices cannot be deleted (on delete restrict): delete the
-- invoices first, so invoice records are never lost by accident.
-- ---------------------------------------------------------------------------

create table public.invoices (
  id             uuid primary key default gen_random_uuid(),
  client_id      uuid not null references public.clients (id) on delete restrict,
  invoice_number text not null check (char_length(btrim(invoice_number)) between 1 and 50),
  invoice_date   date not null,
  amount_inr     numeric(12, 2) not null check (amount_inr >= 0),
  status         public.invoice_status not null default 'unpaid',
  -- Path inside the private "invoices" bucket: <client_id>/<invoice_id>.pdf
  file_path      text unique,
  file_name      text check (file_name is null or char_length(file_name) <= 255),
  file_size      integer check (file_size is null or (file_size > 0 and file_size <= 5242880)),
  uploaded_by    uuid references public.team_members (id) on delete set null default auth.uid(),
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  constraint invoices_file_path_in_client_folder
    check (file_path is null or file_path like client_id::text || '/%')
);

-- Invoice numbers are unique, ignoring upper/lower case and outer spaces.
create unique index invoices_number_unique on public.invoices (lower(btrim(invoice_number)));
create index invoices_client_idx on public.invoices (client_id, invoice_date desc);
create index invoices_uploaded_by_idx on public.invoices (uploaded_by);

create trigger invoices_set_updated_at
  before update on public.invoices
  for each row execute function public.set_updated_at();
