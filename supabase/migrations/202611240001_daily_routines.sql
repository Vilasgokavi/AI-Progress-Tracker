begin;

create table public.daily_routines (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  title text not null check (char_length(trim(title)) between 1 and 120),
  starts_on date not null,
  ends_on date check (ends_on >= starts_on),
  created_at timestamptz not null default now(),
  unique (id, user_id)
);

create index daily_routines_owner_idx on public.daily_routines (user_id, id);
alter table public.daily_routines enable row level security;
revoke all on public.daily_routines from public, anon, authenticated;
grant select, insert, update on public.daily_routines to authenticated;
create policy daily_routines_owner on public.daily_routines for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));
create trigger workspace_change after insert or update or delete on public.daily_routines
  for each row execute function public.broadcast_workspace_change();

alter table public.daily_tasks
  add column routine_id uuid,
  add constraint daily_tasks_routine_owner_fk
    foreign key (routine_id, user_id) references public.daily_routines (id, user_id) on delete cascade,
  add constraint daily_tasks_routine_day_key unique (routine_id, day);

create function public.initialize_daily_routines(from_day date)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  owner_key uuid := auth.uid();
  latest_day date;
begin
  if owner_key is null or from_day is null then return; end if;

  perform pg_advisory_xact_lock(hashtextextended(owner_key::text, 0));
  if exists (select 1 from public.daily_routines where user_id = owner_key) then return; end if;

  select max(day) into latest_day
  from public.daily_tasks where user_id = owner_key and routine_id is null and day <= from_day;

  insert into public.daily_routines (id, user_id, title, starts_on, created_at)
  select id, user_id, title, from_day, created_at
  from public.daily_tasks
  where user_id = owner_key and routine_id is null and day = latest_day;

  if latest_day = from_day then
    update public.daily_tasks d set routine_id = d.id
    where d.user_id = owner_key and d.day = from_day and d.routine_id is null
      and exists (select 1 from public.daily_routines r where r.id = d.id and r.user_id = owner_key);
  end if;
end;
$$;

create function public.record_daily_routine_check(routine_key uuid, check_day date, checked boolean)
returns setof public.daily_tasks
language sql
security invoker
set search_path = ''
as $$
  insert into public.daily_tasks (user_id, routine_id, day, title, done)
  select r.user_id, r.id, check_day, r.title, checked
  from public.daily_routines r
  where r.id = routine_key and r.user_id = (select auth.uid())
    and r.starts_on <= check_day and (r.ends_on is null or check_day < r.ends_on)
  on conflict on constraint daily_tasks_routine_day_key do update set done = excluded.done
  returning *;
$$;

revoke all on function public.initialize_daily_routines(date) from public, anon;
revoke all on function public.record_daily_routine_check(uuid, date, boolean) from public, anon;
grant execute on function public.initialize_daily_routines(date) to authenticated;
grant execute on function public.record_daily_routine_check(uuid, date, boolean) to authenticated;

commit;
