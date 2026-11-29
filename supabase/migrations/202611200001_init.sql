begin;

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  user_id uuid not null unique references auth.users(id) on delete cascade,
  name text not null check (char_length(trim(name)) between 1 and 80),
  reminders boolean not null default true,
  check (id = user_id)
);

create table public.categories (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade default auth.uid(),
  title text not null check (char_length(trim(title)) between 1 and 60)
);
create unique index categories_unique_name on public.categories (user_id, lower(trim(title)));

create table public.tasks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade default auth.uid(),
  title text not null check (char_length(trim(title)) between 1 and 120),
  description text not null default '' check (char_length(description) <= 4000),
  notes text not null default '' check (char_length(notes) <= 4000),
  category text not null default 'Work' check (char_length(trim(category)) between 1 and 60),
  priority text not null default 'Medium' check (priority in ('Low','Medium','High','Urgent')),
  status text not null default 'todo' check (status in ('todo','doing','done')),
  due date,
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  check ((status = 'done') = (completed_at is not null)),
  unique (id, user_id)
);
create index tasks_owner_due on public.tasks (user_id, due);
create index tasks_owner_completion on public.tasks (user_id, completed_at desc) where completed_at is not null;

create table public.subtasks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade default auth.uid(),
  task_id uuid not null,
  title text not null check (char_length(trim(title)) between 1 and 120),
  done boolean not null default false,
  position integer not null default 0 check (position >= 0),
  foreign key (task_id, user_id) references public.tasks(id, user_id) on delete cascade
);
create index subtasks_by_task on public.subtasks (task_id, user_id, position);

create table public.goals (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade default auth.uid(),
  title text not null check (char_length(trim(title)) between 1 and 120),
  description text not null default '' check (char_length(description) <= 4000),
  category text not null check (char_length(trim(category)) between 1 and 60),
  horizon text not null check (horizon in ('Short-term','Long-term')),
  target numeric not null check (target > 0 and target < 'Infinity'::numeric),
  current numeric not null default 0 check (current >= 0 and current < 'Infinity'::numeric),
  unit text not null check (char_length(trim(unit)) between 1 and 40),
  due date,
  color text not null default '#6366f1' check (color ~ '^#[0-9a-fA-F]{6}$'),
  unique (id, user_id)
);
create index goals_owner_due on public.goals (user_id, due);

create function public.log_goal_progress(goal_id uuid)
returns setof public.goals
language sql
security invoker
set search_path = ''
as $$
  update public.goals
  set current = greatest(current, least(target, current + 1))
  where id = goal_id and user_id = (select auth.uid())
  returning *;
$$;
revoke all on function public.log_goal_progress(uuid) from public, anon;
grant execute on function public.log_goal_progress(uuid) to authenticated;

create table public.milestones (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade default auth.uid(),
  goal_id uuid not null,
  title text not null check (char_length(trim(title)) between 1 and 120),
  due date,
  done boolean not null default false,
  foreign key (goal_id, user_id) references public.goals(id, user_id) on delete cascade
);
create index milestones_by_goal on public.milestones (goal_id, user_id);
create index milestones_owner_due on public.milestones (user_id, due);

create table public.habits (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade default auth.uid(),
  title text not null check (char_length(trim(title)) between 1 and 120),
  description text not null default '' check (char_length(description) <= 4000),
  color text not null default '#6366f1' check (color ~ '^#[0-9a-fA-F]{6}$'),
  days integer[] not null check (cardinality(days) between 1 and 7 and days <@ array[0,1,2,3,4,5,6] and array_position(days, null) is null),
  started date not null default current_date,
  unique (id, user_id)
);
create table public.habit_checks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade default auth.uid(),
  habit_id uuid not null,
  day date not null,
  foreign key (habit_id, user_id) references public.habits(id, user_id) on delete cascade,
  unique (habit_id, day)
);
create index habit_checks_owner_day on public.habit_checks (user_id, day);

create table public.focus_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade default auth.uid(),
  kind text not null check (kind in ('Focus','Short break','Long break')),
  category text not null check (char_length(trim(category)) between 1 and 60),
  minutes integer not null check ((kind, minutes) in (('Focus',25),('Short break',5),('Long break',15))),
  ended_at timestamptz not null default now()
);
create index focus_owner_recent on public.focus_sessions (user_id, ended_at desc);

create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade default auth.uid(),
  title text not null check (char_length(trim(title)) between 1 and 120),
  detail text not null check (char_length(detail) <= 1000),
  remind_on date,
  created_at timestamptz not null default now(),
  read boolean not null default false
);
create index notifications_owner_recent on public.notifications (user_id, created_at desc);

create policy "Read own workspace notifications"
  on realtime.messages for select to authenticated
  using (extension = 'broadcast' and (select realtime.topic()) = ('workspace-' || (select auth.uid())::text));

create function public.broadcast_workspace_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  owner uuid;
begin
  if tg_op = 'DELETE' then owner := old.user_id; else owner := new.user_id; end if;
  perform realtime.send(jsonb_build_object('table', tg_table_name), 'change', 'workspace-' || owner::text, true);
  return null;
end;
$$;
revoke all on function public.broadcast_workspace_change() from public, anon, authenticated;

do $$
declare
  relation text;
begin
  foreach relation in array array['profiles','categories','tasks','subtasks','goals','milestones','habits','habit_checks','focus_sessions','notifications'] loop
    execute format('alter table public.%I enable row level security', relation);
    execute format('revoke all on public.%I from public, anon, authenticated', relation);
    execute format('grant select, insert, update, delete on public.%I to authenticated', relation);
    execute format('create policy %I on public.%I for all to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()))', relation || '_owner', relation);
    execute format('create index %I on public.%I (user_id, id)', relation || '_owner_id_idx', relation);
    execute format('create trigger workspace_change after insert or update or delete on public.%I for each row execute function public.broadcast_workspace_change()', relation);
  end loop;
end;
$$;

commit;
