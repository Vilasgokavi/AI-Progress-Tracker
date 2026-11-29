begin;

create table public.weekly_review_usage (
  user_id uuid primary key references auth.users(id) on delete cascade,
  available_at timestamptz not null
);
alter table public.weekly_review_usage enable row level security;
revoke all on public.weekly_review_usage from public, anon, authenticated;

create function public.claim_weekly_review() returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  owner_key uuid := auth.uid();
  changed integer;
begin
  if owner_key is null then return false; end if;
  insert into public.weekly_review_usage as usage (user_id, available_at)
  values (owner_key, statement_timestamp() + interval '1 minute')
  on conflict (user_id) do update
  set available_at = excluded.available_at
  where usage.available_at <= statement_timestamp();
  get diagnostics changed = row_count;
  return changed = 1;
end;
$$;

revoke all on function public.claim_weekly_review() from public, anon;
grant execute on function public.claim_weekly_review() to authenticated;

commit;
