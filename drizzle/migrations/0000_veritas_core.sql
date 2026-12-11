create table public.app_users (
  id uuid primary key default gen_random_uuid(),
  phone_e164 text not null unique,
  country_code text not null,
  display_name text,
  status text not null default 'active',
  daily_limit integer not null default 50,
  created_at timestamptz not null default now(),
  last_login_at timestamptz
);
create table public.otp_requests (
  id uuid primary key default gen_random_uuid(),
  phone_e164 text not null,
  ip text not null,
  purpose text not null,
  status text not null default 'sent',
  attempts integer not null default 0,
  created_at timestamptz not null default now()
);
create index otp_requests_phone_idx on public.otp_requests (phone_e164, created_at desc);
create index otp_requests_ip_idx on public.otp_requests (ip, created_at desc);
create table public.sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.app_users(id) on delete cascade,
  ip text,
  user_agent text,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  revoked_at timestamptz
);
create index sessions_user_idx on public.sessions (user_id);
create table public.conversations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.app_users(id) on delete cascade,
  title text not null default 'Untitled analysis',
  content text not null default '',
  file_name text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index conversations_user_idx on public.conversations (user_id, updated_at desc);
create table public.messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.conversations(id) on delete cascade,
  user_id uuid not null references public.app_users(id) on delete cascade,
  role text not null,
  content text not null,
  saved boolean not null default false,
  created_at timestamptz not null default now()
);
create index messages_conv_idx on public.messages (conversation_id, created_at);
create index messages_user_saved_idx on public.messages (user_id, saved);
create table public.ai_usage (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.app_users(id) on delete cascade,
  input_tokens integer not null default 0,
  output_tokens integer not null default 0,
  created_at timestamptz not null default now()
);
create index ai_usage_user_idx on public.ai_usage (user_id, created_at desc);
create table public.system_errors (
  id uuid primary key default gen_random_uuid(),
  source text not null,
  message text not null,
  created_at timestamptz not null default now()
);
alter table public.app_users enable row level security;
alter table public.otp_requests enable row level security;
alter table public.sessions enable row level security;
alter table public.conversations enable row level security;
alter table public.messages enable row level security;
alter table public.ai_usage enable row level security;
alter table public.system_errors enable row level security;