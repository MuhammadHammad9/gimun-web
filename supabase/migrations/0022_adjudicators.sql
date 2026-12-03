-- Adjudicators: the judges of the moot court, shown on the GMC page with a
-- portrait, title and short biography, the way chairs are shown on a
-- committee page. Additive: no existing row changes.

-- The new collection is allowed.
do $$
declare c text;
begin
  for c in
    select con.conname from pg_constraint con
    where con.conrelid = 'public.content_entries'::regclass and con.contype = 'c'
      and pg_get_constraintdef(con.oid) like '%collection%'
  loop
    execute format('alter table public.content_entries drop constraint %I', c);
  end loop;
end $$;
alter table public.content_entries add constraint content_entries_collection_check
  check (collection in ('announcements','schedule','committees','moot-categories','adjudicators','resources','faq','team','team-groups','sponsors','gallery','clarifications','results','navigation','copy'));

-- Content editors manage adjudicators with the rest of the website content.
create or replace function public.admin_can(p_actor uuid, p_section text, p_write boolean)
returns boolean language plpgsql stable security invoker set search_path = public as $$
declare u admin_users;
begin
  select * into u from admin_users where user_id = p_actor and active;
  if not found then return false; end if;
  if u.role = 'owner' then return true; end if;
  if p_section in ('users', 'close-out') then return false; end if;
  if p_write and u.role = 'viewer' then return false; end if;
  if cardinality(u.sections) > 0 then return p_section = any(u.sections); end if;
  return case u.role
    when 'admin' then true
    when 'editor' then p_section in ('announcements','schedule','committees','moot-categories','adjudicators','resources','faq','team','team-groups','sponsors','gallery','clarifications','results','navigation','copy','media')
    when 'registrar' then p_section in ('registrations','people','inbox','email','event-day','allocations','certificates','feedback')
    when 'checkin' then p_section = 'event-day'
    when 'viewer' then p_section not in ('audit','email')
    else false
  end;
end $$;
revoke all on function public.admin_can(uuid, text, boolean) from public, anon, authenticated;
grant execute on function public.admin_can(uuid, text, boolean) to service_role;

-- Adjudicators belong to GMC, like case categories: an admin of GIMUN only
-- cannot change them.
create or replace function public.content_event(p_collection text, p_data jsonb) returns text
language sql immutable security invoker set search_path = public as $$
  select case
    when p_collection = 'committees' then 'gimun'
    when p_collection in ('moot-categories', 'clarifications', 'adjudicators') then 'moot-cup'
    when p_data->>'track' in ('gimun', 'moot-cup') then p_data->>'track'
  end
$$;
revoke all on function public.content_event(text, jsonb) from public, anon, authenticated;
