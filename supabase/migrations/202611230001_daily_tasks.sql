begin;

create table public.daily_tasks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  day date not null,
  title text not null check (char_length(trim(title)) between 1 and 120),
  done boolean not null default false,
  created_at timestamptz not null default now()
);

create index daily_tasks_owner_id_idx on public.daily_tasks (user_id, id);

alter table public.daily_tasks enable row level security;
revoke all on public.daily_tasks from public, anon, authenticated;
grant select, insert, update, delete on public.daily_tasks to authenticated;

create policy daily_tasks_owner on public.daily_tasks
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

create trigger workspace_change after insert or update or delete on public.daily_tasks
  for each row execute function public.broadcast_workspace_change();

commit;
