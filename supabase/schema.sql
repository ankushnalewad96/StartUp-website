-- Run once in Supabase: Dashboard > SQL Editor > New query > paste > Run.
create table if not exists public.leads (
  id           bigint generated always as identity primary key,
  name         text not null,
  email        text not null,
  organization text not null,
  org_type     text,
  interest     text,
  country      text,
  message      text,
  ip           text,
  user_agent   text,
  created_at   timestamptz not null default now()
);

-- Upgrading an existing table: adds the country column if it is missing.
alter table public.leads add column if not exists country text;

create index if not exists leads_created_at_idx on public.leads (created_at desc);

-- Lock the table down: only the server (using the service_role key) can read or write it.
alter table public.leads enable row level security;
