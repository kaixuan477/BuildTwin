-- Durable traces for the real LLM-backed specialist runtime. Existing
-- decision-bound demo steps remain readable; new objective-only runs may have
-- no decision_id and are grouped by orchestration_run_id.
create table if not exists public.orchestration_runs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  decision_id integer references public.decisions(id) on delete set null,
  objective text not null,
  status text not null default 'queued',
  model text not null,
  error text,
  metadata_json jsonb not null default '{}'::jsonb,
  started_at timestamptz,
  completed_at timestamptz,
  updated_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);

alter table public.agent_runs alter column decision_id drop not null;
alter table public.agent_runs add column if not exists orchestration_run_id uuid references public.orchestration_runs(id) on delete cascade;
alter table public.agent_runs add column if not exists sequence integer not null default 0;
alter table public.agent_runs add column if not exists role text not null default 'legacy_step';
alter table public.agent_runs add column if not exists input_json jsonb not null default '{}'::jsonb;
alter table public.agent_runs add column if not exists output_json jsonb;
alter table public.agent_runs add column if not exists model text;
alter table public.agent_runs add column if not exists provider_request_id text;
alter table public.agent_runs add column if not exists error text;

create index if not exists orchestration_runs_user_created_idx on public.orchestration_runs(user_id, created_at desc);
create index if not exists agent_runs_orchestration_sequence_idx on public.agent_runs(orchestration_run_id, sequence);

alter table public.orchestration_runs enable row level security;

drop policy if exists "users own orchestration runs" on public.orchestration_runs;
create policy "users own orchestration runs"
  on public.orchestration_runs
  for all
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

revoke all on table public.orchestration_runs from anon;
grant select, insert, update, delete on table public.orchestration_runs to authenticated;
