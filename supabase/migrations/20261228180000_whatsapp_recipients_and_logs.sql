-- =============================================================================
-- VYZ · WhatsApp multi-destinatários (gestor + clientes) e trilha completa de logs
--
-- 1. public.whatsapp_recipients
--    Destinatários de relatórios por workspace (clientes ou equipe), com escopo
--    isolado (projects | organization | dashboards), blocos personalizáveis,
--    link do Portal do Cliente cifrado (AES-GCM no servidor), opt-in/opt-out LGPD
--    e status do último envio. Preserva public.whatsapp_subscriptions intacta.
-- 2. public.whatsapp_verification_codes
--    Aceita subscription_id OU recipient_id (exatamente um preenchido), usando a
--    RPC atômica public.whatsapp_code_consume() sem nunca gravar OTP em claro.
-- 3. public.whatsapp_messages
--    Log detalhado de envios, recebimentos, parâmetros de template, payload do
--    provedor, timestamps de entrega/leitura/falha, código de erro e origem.
-- 4. public.whatsapp_recipient_events
--    Trilha de auditoria imutável de toda ação (criação, edição, código, aceite,
--    PARAR/VOLTAR, pausas, envios, falhas, portal link, bloqueio de limite e
--    atualização de entrega).
--
-- Toda escrita nas novas tabelas ocorre exclusivamente pelo servidor (service_role).
-- =============================================================================

-- 1. Destinatários do WhatsApp (clientes e equipe)
create table if not exists public.whatsapp_recipients (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  created_by uuid references auth.users (id) on delete set null,
  updated_by uuid references auth.users (id) on delete set null,
  kind text not null default 'client' check (kind in ('client', 'member')),
  name text not null check (char_length(trim(name)) between 1 and 120),
  phone text not null check (phone ~ '^\+[1-9][0-9]{7,14}$'),
  notes text check (notes is null or char_length(notes) <= 200),
  scope text not null default 'projects' check (scope in ('projects', 'organization', 'dashboards')),
  project_ids uuid[] not null default '{}'::uuid[],
  dashboard_ids uuid[] not null default '{}'::uuid[],
  reports text[] not null default array['boas-vindas', 'semanal']::text[]
    check (reports <@ array['boas-vindas', 'diario', 'semanal', 'alertas']::text[]),
  blocks text[] not null default array['investimento', 'conversoes', 'cpa', 'roas', 'destaques']::text[]
    check (blocks <@ array['investimento', 'conversoes', 'cpa', 'roas', 'receita', 'destaques', 'portal']::text[]),
  portal_dashboard_id uuid references public.dashboards (id) on delete set null,
  portal_share_link_id uuid references public.share_links (id) on delete set null,
  portal_token_enc text,
  audio_summary boolean not null default false,
  status text not null default 'pending' check (status in ('pending', 'active', 'declined', 'expired')),
  verification_method text not null default 'code' check (verification_method in ('code', 'reply_sim')),
  consent_declared_by uuid references auth.users (id) on delete set null,
  consent_declared_at timestamptz,
  verified_at timestamptz,
  opted_in_at timestamptz,
  opt_in_source text check (opt_in_source is null or opt_in_source in ('painel', 'whatsapp')),
  opted_out_at timestamptz,
  opt_out_reason text,
  paused boolean not null default false,
  paused_at timestamptz,
  paused_by uuid references auth.users (id) on delete set null,
  welcome_sent_at timestamptz,
  last_sent_at timestamptz,
  last_sent_kind text,
  last_sent_status text,
  last_error text,
  invite_sent_at timestamptz,
  invite_expires_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (workspace_id, phone)
);

comment on table public.whatsapp_recipients is 'Destinatários de relatórios pelo WhatsApp (clientes e equipe), com escopo isolado, blocos personalizáveis, consentimento LGPD e status de entrega.';

create index if not exists whatsapp_recipients_phone_idx
  on public.whatsapp_recipients (phone);
create index if not exists whatsapp_recipients_workspace_status_idx
  on public.whatsapp_recipients (workspace_id, status);
create index if not exists whatsapp_recipients_active_cron_idx
  on public.whatsapp_recipients (workspace_id, created_at desc)
  where status = 'active' and paused = false and opted_out_at is null;

drop trigger if exists whatsapp_recipients_touch on public.whatsapp_recipients;
create trigger whatsapp_recipients_touch
  before update on public.whatsapp_recipients
  for each row execute function private.touch_updated_at();

-- Auditoria (telefone mascarado por ser dado pessoal)
drop trigger if exists audit on public.whatsapp_recipients;
create trigger audit
  after insert or update or delete on public.whatsapp_recipients
  for each row execute function private.audit_row_change('workspace_id', 'id', 'phone');

alter table public.whatsapp_recipients enable row level security;

drop policy if exists "whatsapp_recipients: admins e membros autorizados leem" on public.whatsapp_recipients;
create policy "whatsapp_recipients: admins e membros autorizados leem" on public.whatsapp_recipients
  for select to authenticated
  using (
    workspace_id in (select private.workspace_ids('admin'))
    or (
      workspace_id in (select private.workspace_ids('member'))
      and (
        scope = 'organization'
        or (
          array_length(project_ids, 1) is not null
          and project_ids <@ array(select private.project_ids('viewer'))
        )
        or (
          scope = 'dashboards'
          and array_length(dashboard_ids, 1) is not null
          and dashboard_ids <@ array(select private.dashboard_ids())
        )
      )
    )
  );

grant select on public.whatsapp_recipients to authenticated;
grant all on public.whatsapp_recipients to service_role;

-- 2. Códigos de verificação: suporta subscription_id OU recipient_id
alter table public.whatsapp_verification_codes
  alter column subscription_id drop not null;

alter table public.whatsapp_verification_codes
  add column if not exists recipient_id uuid references public.whatsapp_recipients (id) on delete cascade;

alter table public.whatsapp_verification_codes
  drop constraint if exists whatsapp_verification_codes_owner_check;
alter table public.whatsapp_verification_codes
  add constraint whatsapp_verification_codes_owner_check
  check (num_nonnulls(subscription_id, recipient_id) = 1);

create index if not exists whatsapp_verification_codes_recipient_idx
  on public.whatsapp_verification_codes (recipient_id, created_at desc)
  where recipient_id is not null;

-- Helper atômico dedicado para destinatários (reaproveita a mesma trava SELECT ... FOR UPDATE)
create or replace function public.whatsapp_recipient_code_consume(
  p_code_id uuid,
  p_matched boolean,
  p_max_attempts integer default 5
)
returns integer
language sql
security definer
set search_path = ''
as $$
  select public.whatsapp_code_consume(p_code_id, p_matched, p_max_attempts);
$$;

revoke all on function public.whatsapp_recipient_code_consume(uuid, boolean, integer) from public, anon, authenticated;
grant execute on function public.whatsapp_recipient_code_consume(uuid, boolean, integer) to service_role;

-- 3. Log detalhado de mensagens do WhatsApp
alter table public.whatsapp_messages
  add column if not exists recipient_id uuid references public.whatsapp_recipients (id) on delete cascade,
  add column if not exists workspace_id uuid references public.workspaces (id) on delete cascade,
  add column if not exists phone text,
  add column if not exists scope text,
  add column if not exists project_ids uuid[],
  add column if not exists dashboard_ids uuid[],
  add column if not exists blocks text[],
  add column if not exists template_params jsonb,
  add column if not exists provider_payload jsonb,
  add column if not exists delivery_status text,
  add column if not exists delivered_at timestamptz,
  add column if not exists read_at timestamptz,
  add column if not exists failed_at timestamptz,
  add column if not exists error_code text,
  add column if not exists triggered_by text,
  add column if not exists actor_id uuid references auth.users (id) on delete set null;

alter table public.whatsapp_messages
  drop constraint if exists whatsapp_messages_kind_check;
alter table public.whatsapp_messages
  add constraint whatsapp_messages_kind_check
  check (kind in ('codigo', 'convite', 'boas-vindas', 'diario', 'semanal', 'alertas', 'teste', 'texto', 'resposta'));

alter table public.whatsapp_messages
  drop constraint if exists whatsapp_messages_delivery_status_check;
alter table public.whatsapp_messages
  add constraint whatsapp_messages_delivery_status_check
  check (delivery_status is null or delivery_status in ('queued', 'sent', 'delivered', 'read', 'failed', 'simulated', 'received'));

alter table public.whatsapp_messages
  drop constraint if exists whatsapp_messages_triggered_by_check;
alter table public.whatsapp_messages
  add constraint whatsapp_messages_triggered_by_check
  check (triggered_by is null or triggered_by in ('cron_daily', 'cron_weekly', 'cron_alerts', 'manual_test', 'verification', 'welcome', 'webhook_inbound', 'api'));

create index if not exists whatsapp_messages_workspace_idx
  on public.whatsapp_messages (workspace_id, created_at desc)
  where workspace_id is not null;
create index if not exists whatsapp_messages_recipient_idx
  on public.whatsapp_messages (recipient_id, created_at desc)
  where recipient_id is not null;
create index if not exists whatsapp_messages_provider_id_idx
  on public.whatsapp_messages (provider_message_id)
  where provider_message_id is not null;

-- Atualiza RLS de leitura de whatsapp_messages para cobrir destinatários autorizados
drop policy if exists "whatsapp_messages: admins e membros autorizados leem destinatarios" on public.whatsapp_messages;
create policy "whatsapp_messages: admins e membros autorizados leem destinatarios" on public.whatsapp_messages
  for select to authenticated
  using (
    (workspace_id is not null and workspace_id in (select private.workspace_ids('admin')))
    or (
      recipient_id is not null
      and recipient_id in (select r.id from public.whatsapp_recipients r)
    )
  );

-- 4. Trilha de auditoria imutável dos destinatários e eventos do WhatsApp
create table if not exists public.whatsapp_recipient_events (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  recipient_id uuid references public.whatsapp_recipients (id) on delete set null,
  subscription_id uuid references public.whatsapp_subscriptions (id) on delete set null,
  actor_id uuid references auth.users (id) on delete set null,
  event_type text not null check (event_type in (
    'created',
    'updated',
    'deleted',
    'code_sent',
    'code_failed',
    'verified',
    'opt_in',
    'opt_out',
    'resumed',
    'paused',
    'unpaused',
    'expired',
    'report_sent',
    'report_failed',
    'report_skipped',
    'portal_link_created',
    'portal_link_revoked',
    'limit_blocked',
    'delivery_updated'
  )),
  source text not null check (source in ('web', 'api', 'mobile', 'webhook', 'cron')),
  phone text,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

comment on table public.whatsapp_recipient_events is 'Trilha de auditoria imutável de eventos do WhatsApp (cadastro, verificação, opt-in/opt-out, envios, falhas, portal links, limites e entregas).';

create index if not exists whatsapp_recipient_events_workspace_idx
  on public.whatsapp_recipient_events (workspace_id, created_at desc);
create index if not exists whatsapp_recipient_events_recipient_idx
  on public.whatsapp_recipient_events (recipient_id, created_at desc)
  where recipient_id is not null;

alter table public.whatsapp_recipient_events enable row level security;

drop policy if exists "whatsapp_recipient_events: admins e membros autorizados leem" on public.whatsapp_recipient_events;
create policy "whatsapp_recipient_events: admins e membros autorizados leem" on public.whatsapp_recipient_events
  for select to authenticated
  using (
    workspace_id in (select private.workspace_ids('admin'))
    or (
      recipient_id is not null
      and recipient_id in (select r.id from public.whatsapp_recipients r)
    )
  );

grant select on public.whatsapp_recipient_events to authenticated;
grant all on public.whatsapp_recipient_events to service_role;
