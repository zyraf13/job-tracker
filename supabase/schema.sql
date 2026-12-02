-- AI Job Application Tracker — Supabase schema
-- Jalankan di Supabase SQL Editor (atau `supabase db push`).

create extension if not exists "pgcrypto";

-- ---------------------------------------------------------------- applications
create table if not exists public.applications (
  id                 uuid primary key default gen_random_uuid(),
  user_id            uuid,
  company            text not null,
  role               text not null,
  -- kolom turunan untuk unique constraint anti-duplikat
  normalized_company text generated always as (lower(trim(company))) stored,
  normalized_role    text generated always as (lower(trim(role)))    stored,
  status             text not null default 'applied'
                     check (status in ('applied','screening','interview','offer','rejected','withdrawn')),
  source             text,
  job_url            text,
  applied_date       date not null default current_date,
  deadline           date,
  salary_range       text,
  location           text,
  notes              text,
  raw_input          text,
  confidence         numeric,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  -- lapisan anti-duplikat di level DB (bukan cuma aplikasi)
  constraint applications_unique_company_role
    unique (user_id, normalized_company, normalized_role)
);

create index if not exists applications_status_idx on public.applications (status);
create index if not exists applications_updated_idx on public.applications (updated_at desc);

-- ---------------------------------------------------------------- events
create table if not exists public.events (
  id             uuid primary key default gen_random_uuid(),
  application_id uuid not null references public.applications(id) on delete cascade,
  type           text not null default 'note'
                 check (type in ('created','status_change','note','interview','ai')),
  note           text,
  created_at     timestamptz not null default now()
);

create index if not exists events_application_idx on public.events (application_id, created_at desc);

-- ---------------------------------------------------------------- updated_at trigger
create or replace function public.touch_updated_at() returns trigger
language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end $$;

drop trigger if exists applications_touch_updated_at on public.applications;
create trigger applications_touch_updated_at
  before update on public.applications
  for each row execute function public.touch_updated_at();

-- ---------------------------------------------------------------- RLS
-- MVP: single user, akses lewat anon key dari server (webhook + dashboard).
-- Saat multi-user diaktifkan: ganti policy jadi `auth.uid() = user_id`.
alter table public.applications enable row level security;
alter table public.events       enable row level security;

drop policy if exists applications_all_anon on public.applications;
create policy applications_all_anon on public.applications
  for all using (true) with check (true);

drop policy if exists events_all_anon on public.events;
create policy events_all_anon on public.events
  for all using (true) with check (true);
