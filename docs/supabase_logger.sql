create table if not exists public.logs (
  id           uuid primary key default gen_random_uuid(),
  created_at   timestamptz not null default now(),
  level        text not null check (level in ('debug','info','warn','error')),
  message      text not null,
  context      jsonb not null default '{}'::jsonb,
  app_version  text,
  platform     text,
  device_id    text,
  device_name  text
);

create index if not exists logs_created_at_idx on public.logs (created_at desc);
create index if not exists logs_level_created_at_idx on public.logs (level, created_at desc);
create index if not exists logs_device_id_idx on public.logs (device_id);

alter table public.logs enable row level security;

create policy "anon can insert logs"
on public.logs
for insert
to anon
with check (true);

create policy "service role can select logs"
on public.logs
for select
to service_role
using (true);