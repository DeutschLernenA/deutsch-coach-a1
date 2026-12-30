-- Deutsch Coach: multi-user adaptive learning foundation
-- Run in Supabase SQL Editor after enabling Anonymous Sign-Ins in Auth settings.
create extension if not exists pgcrypto;

create table if not exists public.profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null check (char_length(trim(display_name)) between 1 and 60),
  current_level text not null default 'A0' check (current_level in ('A0','A0+','A1','A2','B1','B2','C1')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.learning_progress (
  user_id uuid primary key references auth.users(id) on delete cascade,
  state jsonb not null default '{}'::jsonb,
  schema_version integer not null default 1,
  updated_at timestamptz not null default now()
);

create table if not exists public.skill_metrics (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  skill text not null check (skill in ('lesen','hoeren','schreiben','grammatik','wortschatz')),
  level text not null,
  attempts integer not null default 0 check (attempts >= 0),
  correct integer not null default 0 check (correct >= 0 and correct <= attempts),
  avg_response_ms integer,
  last_practised_at timestamptz,
  unique(user_id, skill, level)
);

create table if not exists public.question_history (
  user_id uuid not null references auth.users(id) on delete cascade,
  question_id text not null,
  exam_id text not null,
  seen_at timestamptz not null default now(),
  correct boolean,
  skill text not null,
  primary key(user_id, question_id, exam_id)
);

create table if not exists public.exam_attempts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  exam_id text not null,
  exam_type text not null check (exam_type in ('unit','revision','placement')),
  level text not null,
  score numeric(5,2),
  skill_scores jsonb not null default '{}'::jsonb,
  completed_at timestamptz not null default now(),
  duration_seconds integer
);

create index if not exists question_history_user_seen_idx
  on public.question_history(user_id, seen_at desc);
create index if not exists exam_attempts_user_completed_idx
  on public.exam_attempts(user_id, completed_at desc);
create index if not exists skill_metrics_user_skill_idx
  on public.skill_metrics(user_id, skill, level);

alter table public.profiles enable row level security;
alter table public.learning_progress enable row level security;
alter table public.skill_metrics enable row level security;
alter table public.question_history enable row level security;
alter table public.exam_attempts enable row level security;

create policy "profile owner only" on public.profiles
  for all to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "progress owner only" on public.learning_progress
  for all to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "skill metrics owner only" on public.skill_metrics
  for all to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "question history owner only" on public.question_history
  for all to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "exam attempts owner only" on public.exam_attempts
  for all to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- Never expose the service_role key in browser code. The anon/publishable key is intended
-- for client use only when RLS is enabled. Derive user_id from auth.uid() in policies.
