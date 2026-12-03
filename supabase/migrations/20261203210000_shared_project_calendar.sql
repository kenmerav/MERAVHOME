create table public.project_calendar_workspace (
  id integer primary key check (id = 1),
  revision bigint not null default 1,
  state jsonb not null check (
    state->>'version' = '1' and jsonb_typeof(state->'events') = 'array'
    and jsonb_typeof(state->'projects') = 'array' and jsonb_typeof(state->'people') = 'array'
  )
);
alter table public.project_calendar_workspace enable row level security;
revoke all on public.project_calendar_workspace from anon, authenticated;
grant select, update (state, revision) on public.project_calendar_workspace to authenticated;
grant all on public.project_calendar_workspace to service_role;
create policy calendar_team_read on public.project_calendar_workspace for select to authenticated
using (public.is_active_studio_team_member((select auth.uid())));
create policy calendar_team_write on public.project_calendar_workspace for update to authenticated
using (public.is_active_studio_team_member((select auth.uid())))
with check (public.is_active_studio_team_member((select auth.uid())));

create table public.project_calendar_reminder_previews (
  event_id text not null, due_at timestamptz not null, event_date text not null,
  recipient_id text not null, recipient_name text not null, title text not null, channel text not null,
  primary key(event_id,due_at,event_date,recipient_id,channel)
);
alter table public.project_calendar_reminder_previews enable row level security;
revoke all on public.project_calendar_reminder_previews from anon,authenticated;
grant select on public.project_calendar_reminder_previews to authenticated;
create policy calendar_team_preview_read on public.project_calendar_reminder_previews for select to authenticated
using (public.is_active_studio_team_member((select auth.uid())));

create function public.record_project_calendar_previews() returns void
language sql set search_path='' as $$
  insert into public.project_calendar_reminder_previews
  select distinct e->>'id', timing.due, e->>'date', p->>'id', p->>'name', e->>'title', c.channel
  from public.project_calendar_workspace w
  cross join lateral jsonb_array_elements(w.state->'events') e
  cross join lateral jsonb_array_elements_text(e->'reminderOffsets') offsets(days)
  cross join lateral jsonb_array_elements(w.state->'people') p
  cross join (values ('email'),('popup')) c(channel)
  cross join lateral (select (now() at time zone 'America/Phoenix')::date as today) clock
  cross join lateral (select case when days='0' and e->>'kind'='reminder' then e->>'time' end as event_time) et
  cross join lateral (select coalesce(et.event_time,e->>'reminderTime','09:00') as hour) h
  cross join lateral (select (clock.today + case when h.hour ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' then h.hour::time else time '09:00' end) at time zone 'America/Phoenix' as due) timing
  where e->>'status' not in ('completed','cancelled')
    and e->>'date' = (clock.today + case when days ~ '^[0-9]{1,3}$' then days::int end)::text
    and (p->>'id'='katie' or (e->'assigneeIds') ? (p->>'id'))
    and e->>(c.channel || 'Enabled')='true'
    and timing.due <= now()
    and to_char(timing.due at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') >= coalesce(e->>'remindersNotBefore',e->>'createdAt')
  on conflict do nothing
$$;
revoke all on function public.record_project_calendar_previews() from public,anon,authenticated;
create extension if not exists pg_cron;
select cron.schedule('studio-project-calendar-previews','* * * * *','select public.record_project_calendar_previews()');
