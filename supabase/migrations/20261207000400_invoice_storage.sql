-- Arcaven CRM: private storage bucket for invoice PDFs.
--
-- * Private: files are never public. The app opens them with signed links
--   that expire after 60 seconds.
-- * Supabase itself rejects anything that is not a PDF or is over 5 MB,
--   so the limit cannot be bypassed from the browser.
-- * Files are stored as <client_id>/<invoice_id>.pdf

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('invoices', 'invoices', false, 5242880, array['application/pdf'])
on conflict (id) do update
  set public             = false,
      file_size_limit    = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

create policy "Team can view invoice files"
  on storage.objects for select
  to authenticated
  using (bucket_id = 'invoices' and (select public.is_team_member()));

create policy "Team can upload invoice files"
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id = 'invoices'
    and (select public.is_team_member())
    and lower(storage.extension(name)) = 'pdf'
  );

create policy "Team can replace invoice files"
  on storage.objects for update
  to authenticated
  using (bucket_id = 'invoices' and (select public.is_team_member()))
  with check (
    bucket_id = 'invoices'
    and (select public.is_team_member())
    and lower(storage.extension(name)) = 'pdf'
  );

create policy "Team can delete invoice files"
  on storage.objects for delete
  to authenticated
  using (bucket_id = 'invoices' and (select public.is_team_member()));
