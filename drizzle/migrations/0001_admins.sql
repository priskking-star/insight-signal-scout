create table public.admins (
  user_id uuid primary key references public.app_users(id) on delete cascade,
  created_at timestamptz not null default now()
);
alter table public.admins enable row level security;
create table public.app_settings (
  id integer primary key default 1,
  default_daily_limit integer not null default 50,
  registrations_open boolean not null default true
);
insert into public.app_settings (id) values (1);
alter table public.app_settings enable row level security;