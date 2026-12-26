-- =============================================================================
-- VYZ · Onda 2
--   1. whatsapp_subscriptions.audio_summary: preferência de resumo em áudio do VYZ
--   2. workspace_custom_domains: domínio próprio no White-Label + verificação DNS
--   3. insights_account_period: alcance e frequência reais do período na Meta
-- =============================================================================

-- 1. Preferência de resumo em áudio no WhatsApp
alter table public.whatsapp_subscriptions
  add column if not exists audio_summary boolean not null default false;

grant update (audio_summary) on public.whatsapp_subscriptions to authenticated;

-- 2. Domínio próprio no White-Label (ex.: painel.suaagencia.com.br)
create table if not exists public.workspace_custom_domains (
  workspace_id uuid primary key references public.workspaces (id) on delete cascade,
  hostname text not null unique
    check (
      hostname = lower(hostname)
      and char_length(hostname) between 4 and 253
      and hostname ~ '^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?(\.[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?)+$'
    ),
  verification_token text not null,
  status text not null default 'pending' check (status in ('pending', 'verified', 'failed')),
  verified_at timestamptz,
  last_checked_at timestamptz,
  last_error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

comment on table public.workspace_custom_domains is 'Domínio próprio configurado pelo workspace para exibir links compartilhados (/r/...) em White-Label.';

drop trigger if exists workspace_custom_domains_touch on public.workspace_custom_domains;
create trigger workspace_custom_domains_touch
  before update on public.workspace_custom_domains
  for each row execute function private.touch_updated_at();

alter table public.workspace_custom_domains enable row level security;

drop policy if exists "workspace_custom_domains: membros leem" on public.workspace_custom_domains;
create policy "workspace_custom_domains: membros leem" on public.workspace_custom_domains
  for select to authenticated
  using (workspace_id in (select private.workspace_ids('viewer')));

drop policy if exists "workspace_custom_domains: admins criam" on public.workspace_custom_domains;
create policy "workspace_custom_domains: admins criam" on public.workspace_custom_domains
  for insert to authenticated
  with check (workspace_id in (select private.workspace_ids('admin')));

drop policy if exists "workspace_custom_domains: admins atualizam" on public.workspace_custom_domains;
create policy "workspace_custom_domains: admins atualizam" on public.workspace_custom_domains
  for update to authenticated
  using (workspace_id in (select private.workspace_ids('admin')))
  with check (workspace_id in (select private.workspace_ids('admin')));

drop policy if exists "workspace_custom_domains: admins removem" on public.workspace_custom_domains;
create policy "workspace_custom_domains: admins removem" on public.workspace_custom_domains
  for delete to authenticated
  using (workspace_id in (select private.workspace_ids('admin')));

grant select, insert, update, delete on public.workspace_custom_domains to authenticated;

create or replace function public.resolve_custom_domain(p_hostname text)
returns uuid
language sql
security definer
stable
set search_path = public
as $$
  select workspace_id
  from public.workspace_custom_domains
  where hostname = lower(trim(p_hostname))
    and status = 'verified'
  limit 1;
$$;

grant execute on function public.resolve_custom_domain(text) to anon, authenticated;

-- 3. Alcance e frequência reais do período (sem somar alcance diário)
create table if not exists public.insights_account_period (
  ad_account_id uuid not null references public.ad_accounts (id) on delete cascade,
  date_from date not null,
  date_to date not null,
  reach bigint,
  frequency numeric,
  impressions bigint,
  synced_at timestamptz not null default now(),
  primary key (ad_account_id, date_from, date_to)
);

comment on table public.insights_account_period is 'Alcance e frequência deduplicados no nível do período retornados pela API de insights da conta (ex.: Meta Ads).';

alter table public.insights_account_period enable row level security;

drop policy if exists "insights_account_period: membros leem" on public.insights_account_period;
create policy "insights_account_period: membros leem" on public.insights_account_period
  for select to authenticated
  using (
    ad_account_id in (
      select id from public.ad_accounts
      where workspace_id in (select private.workspace_ids('viewer'))
    )
  );

grant select on public.insights_account_period to authenticated;
