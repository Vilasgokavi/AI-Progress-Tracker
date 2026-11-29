begin;

alter table public.daily_routines
  add column schedule_changes jsonb not null default '[]'::jsonb
    check (jsonb_typeof(schedule_changes) = 'array');

create table public.daily_rest_days (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  day date not null,
  unique (user_id, day)
);
alter table public.daily_rest_days enable row level security;
revoke all on public.daily_rest_days from public, anon, authenticated;
grant select, insert, delete on public.daily_rest_days to authenticated;
create policy daily_rest_days_owner on public.daily_rest_days for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));
create trigger workspace_change after insert or delete on public.daily_rest_days
  for each row execute function public.broadcast_workspace_change();

create function public.change_daily_schedule(
  routine_key uuid, task_title text, effective_on date, weekdays integer[]
)
returns setof public.daily_routines
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if auth.uid() is null then return; end if;
  if effective_on is null or effective_on < current_date
      or weekdays is null or cardinality(weekdays) not between 1 and 7
      or array_position(weekdays, null) is not null
      or not weekdays <@ array[0,1,2,3,4,5,6]
      or cardinality(weekdays) <> (select count(distinct d) from unnest(weekdays) d) then
    raise exception 'Choose one or more valid weekdays for the new schedule.';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(auth.uid()::text, 0));
  return query
    update public.daily_routines r
    set title = task_title,
        schedule_changes = (
          select jsonb_agg(change order by change->>'from')
          from (
            select change from jsonb_array_elements(r.schedule_changes) as previous(change)
            where (change->>'from')::date <> effective_on
            union all
            select jsonb_build_object('from', to_char(effective_on, 'YYYY-MM-DD'), 'days', to_jsonb(weekdays))
          ) changes
        )
    where r.id = routine_key and r.user_id = (select auth.uid())
      and (r.ends_on is null or effective_on < r.ends_on)
    returning r.*;
end;
$$;

create function public.set_daily_rest_day(rest_date date, planned boolean)
returns setof public.daily_rest_days
language plpgsql
security invoker
set search_path = ''
as $$
declare
  owner_key uuid := auth.uid();
begin
  if owner_key is null then return; end if;
  if rest_date is null or rest_date < current_date - 1 then
    raise exception 'Choose today or a future date.';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(owner_key::text, 0));
  if planned then
    if exists (
      select 1 from public.daily_tasks
      where user_id = owner_key and day = rest_date and done
    ) then
      raise exception 'This date already has completed checklist tasks.';
    end if;
    insert into public.daily_rest_days(user_id, day)
    values (owner_key, rest_date) on conflict (user_id, day) do nothing;
    return query select * from public.daily_rest_days
      where user_id = owner_key and day = rest_date;
  else
    delete from public.daily_rest_days where user_id = owner_key and day = rest_date;
  end if;
end;
$$;

create or replace function public.record_daily_routine_check(routine_key uuid, check_day date, checked boolean)
returns setof public.daily_tasks
language plpgsql
security invoker
set search_path = ''
as $$
declare
  owner_key uuid := auth.uid();
begin
  if owner_key is null then return; end if;
  perform pg_advisory_xact_lock(hashtextextended(owner_key::text, 0));
  if exists (
    select 1 from public.daily_rest_days where user_id = owner_key and day = check_day
  ) then raise exception 'This date is a planned rest day.'; end if;
  return query
    insert into public.daily_tasks (user_id, routine_id, day, title, done)
    select r.user_id, r.id, check_day, r.title, checked
    from public.daily_routines r
    where r.id = routine_key and r.user_id = owner_key
      and r.starts_on <= check_day and (r.ends_on is null or check_day < r.ends_on)
      and coalesce((
        select change->'days' from jsonb_array_elements(r.schedule_changes) as schedule(change)
        where (change->>'from')::date <= check_day
        order by change->>'from' desc limit 1
      ), '[0,1,2,3,4,5,6]'::jsonb) @> jsonb_build_array(extract(dow from check_day)::integer)
    on conflict on constraint daily_tasks_routine_day_key do update set done = excluded.done
    returning *;
end;
$$;

create function public.restore_progressflow_workspace(backup jsonb)
returns integer
language plpgsql
security invoker
set search_path = ''
as $$
declare
  owner_key uuid := auth.uid();
  relation record;
  constraint_filter text;
  selected_columns text;
  inserted integer;
  total integer := 0;
begin
  if owner_key is null then raise exception 'Sign in to restore your workspace.'; end if;
  if jsonb_typeof(backup) is distinct from 'object' then
    raise exception 'Invalid backup.';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(owner_key::text, 0));
  for relation in select * from (values
    ('profiles', 'id, name, reminders'),
    ('categories', 'id, title'),
    ('tasks', 'id, title, description, notes, category, priority, status, due, completed_at, created_at'),
    ('goals', 'id, title, description, category, horizon, target, current, unit, due, color'),
    ('habits', 'id, title, description, color, days, started'),
    ('daily_routines', 'id, title, starts_on, ends_on, created_at, schedule_changes'),
    ('subtasks', 'id, task_id, title, done, position'),
    ('milestones', 'id, goal_id, title, due, done'),
    ('habit_checks', 'id, habit_id, day'),
    ('daily_tasks', 'id, day, title, done, created_at, routine_id'),
    ('daily_rest_days', 'id, day'),
    ('focus_sessions', 'id, kind, minutes, category, ended_at'),
    ('notifications', 'id, title, detail, created_at, read, remind_on')
  ) tables(name, columns)
  loop
    if not (backup ? relation.name) then continue; end if;
    selected_columns := case when relation.name = 'profiles' then '$1, name, reminders' else relation.columns end;
    constraint_filter := case relation.name
      when 'daily_tasks' then
        ' where not r.done or not exists (select 1 from public.daily_rest_days d where d.user_id = $1 and d.day = r.day)'
      when 'daily_rest_days' then
        ' where not exists (select 1 from public.daily_tasks d where d.user_id = $1 and d.day = r.day and d.done)'
      else ''
    end;
    execute format(
      'insert into public.%I (user_id, %s) select $1, %s from jsonb_populate_recordset(null::public.%I, $2) r%s on conflict do nothing',
      relation.name, relation.columns, selected_columns, relation.name, constraint_filter
    ) using owner_key, backup->relation.name;
    get diagnostics inserted = row_count;
    total := total + inserted;
  end loop;
  return total;
end;
$$;

revoke all on function public.change_daily_schedule(uuid, text, date, integer[]) from public, anon;
revoke all on function public.set_daily_rest_day(date, boolean) from public, anon;
revoke all on function public.restore_progressflow_workspace(jsonb) from public, anon;
grant execute on function public.change_daily_schedule(uuid, text, date, integer[]) to authenticated;
grant execute on function public.set_daily_rest_day(date, boolean) to authenticated;
grant execute on function public.restore_progressflow_workspace(jsonb) to authenticated;

commit;
