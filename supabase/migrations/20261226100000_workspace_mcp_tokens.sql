-- =============================================================================
-- VYZ · Servidor MCP oficial (/api/mcp) — Tokens por workspace
--
-- Permite que admins do workspace gerem tokens Bearer (vyz_mcp_...) para conectar
-- clientes MCP (Claude, ChatGPT, etc.) ao endpoint /api/mcp em modo somente leitura,
-- estritamente isolado ao workspace do token.
-- =============================================================================

create table if not exists public.workspace_mcp_tokens (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  name text not null check (char_length(trim(name)) between 1 and 80),
  token_prefix text not null check (char_length(token_prefix) between 8 and 24),
  token_hash text not null unique check (token_hash ~ '^[0-9a-f]{64}$'),
  last_used_at timestamptz,
  revoked_at timestamptz,
  created_by uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now()
);

comment on table public.workspace_mcp_tokens is
  'Tokens Bearer (SHA-256) para acesso somente leitura ao Servidor MCP oficial do Vyzualize (/api/mcp).';

create index if not exists workspace_mcp_tokens_ws_idx
  on public.workspace_mcp_tokens (workspace_id, created_at desc);

create index if not exists workspace_mcp_tokens_active_hash_idx
  on public.workspace_mcp_tokens (token_hash)
  where revoked_at is null;

alter table public.workspace_mcp_tokens enable row level security;

drop policy if exists "workspace_mcp_tokens: admin le" on public.workspace_mcp_tokens;
create policy "workspace_mcp_tokens: admin le" on public.workspace_mcp_tokens
  for select to authenticated
  using (workspace_id in (select private.workspace_ids('admin')));

drop policy if exists "workspace_mcp_tokens: admin cria" on public.workspace_mcp_tokens;
create policy "workspace_mcp_tokens: admin cria" on public.workspace_mcp_tokens
  for insert to authenticated
  with check (
    workspace_id in (select private.workspace_ids('admin'))
    and created_by = (select auth.uid())
  );

drop policy if exists "workspace_mcp_tokens: admin atualiza" on public.workspace_mcp_tokens;
create policy "workspace_mcp_tokens: admin atualiza" on public.workspace_mcp_tokens
  for update to authenticated
  using (workspace_id in (select private.workspace_ids('admin')))
  with check (workspace_id in (select private.workspace_ids('admin')));

drop policy if exists "workspace_mcp_tokens: admin apaga" on public.workspace_mcp_tokens;
create policy "workspace_mcp_tokens: admin apaga" on public.workspace_mcp_tokens
  for delete to authenticated
  using (workspace_id in (select private.workspace_ids('admin')));

grant select, insert, update, delete on public.workspace_mcp_tokens to authenticated;
