begin;

create or replace function public.set_daily_rest_day(rest_date date, planned boolean)
returns setof public.daily_rest_days
language plpgsql
security invoker
set search_path = ''
as $$
declare
  owner_key uuid := auth.uid();
begin
  if owner_key is null then return; end if;
  if rest_date is null or not isfinite(rest_date) then
    raise exception 'Choose a valid date.';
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

commit;
