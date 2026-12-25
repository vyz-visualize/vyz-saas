-- =============================================================================
-- VYZ · Link de Conexão para o Cliente (/conectar/[token])
--
-- Permite que a agência envie um link temporário (validade padrão de 7 dias)
-- para o cliente conectar suas próprias contas de anúncio, GA4 ou CRM sem
-- precisar criar login no Vyzualize nem compartilhar senha.
--
-- Segurança:
--   - Apenas o sha256 do token fica salvo (token_hash).
--   - RLS estrito: somente admins da organização listam, criam e revogam links.
--   - Visitantes públicos (anon) não têm acesso direto à tabela; o servidor
--     valida o token com service_role + rate limit antes de iniciar o OAuth.
--   - oauth_states ganha client_invite_id e project_id opcionais para vincular
--     automaticamente as contas conectadas ao cliente (projeto) certo.
-- =============================================================================

create table if not exists public.client_connection_invites (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  project_id uuid not null references public.projects (id) on delete cascade,
  token_hash text not null unique check (token_hash ~ '^[0-9a-f]{64}$'),
  allowed_providers text[] not null check (cardinality(allowed_providers) > 0),
  client_name text not null check (char_length(client_name) between 1 and 140),
  expires_at timestamptz not null default (now() + interval '7 days'),
  used_at timestamptz,
  revoked_at timestamptz,
  created_by uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now()
);

comment on table public.client_connection_invites is
  'Convites temporários para o cliente conectar contas de anúncio/analytics/CRM sem login no Vyzualize.';

create index if not exists client_connection_invites_ws_idx
  on public.client_connection_invites (workspace_id, created_at desc);

create index if not exists client_connection_invites_project_idx
  on public.client_connection_invites (project_id);

alter table public.client_connection_invites enable row level security;

drop policy if exists "client_connection_invites: admin le" on public.client_connection_invites;
create policy "client_connection_invites: admin le" on public.client_connection_invites
  for select to authenticated
  using (workspace_id in (select private.workspace_ids('admin')));

drop policy if exists "client_connection_invites: admin cria" on public.client_connection_invites;
create policy "client_connection_invites: admin cria" on public.client_connection_invites
  for insert to authenticated
  with check (
    workspace_id in (select private.workspace_ids('admin'))
    and created_by = (select auth.uid())
  );

drop policy if exists "client_connection_invites: admin revoga" on public.client_connection_invites;
create policy "client_connection_invites: admin revoga" on public.client_connection_invites
  for update to authenticated
  using (
    workspace_id in (select private.workspace_ids('admin'))
    and revoked_at is null
  )
  with check (
    workspace_id in (select private.workspace_ids('admin'))
    and revoked_at is not null
  );

revoke all on public.client_connection_invites from public, anon;
grant select on public.client_connection_invites to authenticated;
grant insert (workspace_id, project_id, token_hash, allowed_providers, client_name, expires_at, created_by)
  on public.client_connection_invites to authenticated;
grant update (revoked_at) on public.client_connection_invites to authenticated;

-- Vincula opcionalmente um state OAuth a um convite de cliente e ao projeto destino
alter table public.oauth_states
  add column if not exists client_invite_id uuid references public.client_connection_invites (id) on delete set null,
  add column if not exists project_id uuid references public.projects (id) on delete set null;

create index if not exists oauth_states_client_invite_idx
  on public.oauth_states (client_invite_id)
  where client_invite_id is not null;
