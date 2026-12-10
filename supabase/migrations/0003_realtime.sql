-- Let the browser subscribe to its own activity changes.
--
-- Realtime needs the table in the publication, and replica identity full so
-- UPDATE events carry user_id (the filter column).

alter table public.activities replica identity full;

do $$
begin
  if not exists (
    select 1
    from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'activities'
  ) then
    alter publication supabase_realtime add table public.activities;
  end if;
end $$;
