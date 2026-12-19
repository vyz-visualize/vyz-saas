-- =============================================================================
-- VYZ · Histórico de conversas do Assistente VYZ
--
-- Guarda cada conversa e cada mensagem (pergunta do usuário e resposta do VYZ,
-- seja pelo motor local ou pelo motor com IA), com métricas de ferramentas,
-- tokens e latência para acompanhamento de uso e custo.
--
-- RLS: cada usuário lê e escreve apenas as próprias conversas e mensagens
-- dentro de organizações (workspaces) das quais é membro.
-- =============================================================================

create table if not exists public.agent_conversations (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  project_id uuid references public.projects (id) on delete set null,
  user_id uuid not null references auth.users (id) on delete cascade,
  title text check (title is null or char_length(title) <= 200),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
comment on table public.agent_conversations is 'Conversas do usuário com o Assistente VYZ (site e app).';

create index if not exists agent_conversations_ws_user_idx
  on public.agent_conversations (workspace_id, user_id, updated_at desc);

drop trigger if exists agent_conversations_touch on public.agent_conversations;
create trigger agent_conversations_touch
  before update on public.agent_conversations
  for each row execute function private.touch_updated_at();

alter table public.agent_conversations enable row level security;

drop policy if exists "agent_conversations: usuario le proprias" on public.agent_conversations;
create policy "agent_conversations: usuario le proprias" on public.agent_conversations
  for select to authenticated
  using (user_id = (select auth.uid()) and workspace_id in (select private.workspace_ids()));

drop policy if exists "agent_conversations: usuario cria proprias" on public.agent_conversations;
create policy "agent_conversations: usuario cria proprias" on public.agent_conversations
  for insert to authenticated
  with check (user_id = (select auth.uid()) and workspace_id in (select private.workspace_ids()));

drop policy if exists "agent_conversations: usuario atualiza proprias" on public.agent_conversations;
create policy "agent_conversations: usuario atualiza proprias" on public.agent_conversations
  for update to authenticated
  using (user_id = (select auth.uid()) and workspace_id in (select private.workspace_ids()))
  with check (user_id = (select auth.uid()) and workspace_id in (select private.workspace_ids()));

drop policy if exists "agent_conversations: usuario apaga proprias" on public.agent_conversations;
create policy "agent_conversations: usuario apaga proprias" on public.agent_conversations
  for delete to authenticated
  using (user_id = (select auth.uid()) and workspace_id in (select private.workspace_ids()));

grant select, insert, update, delete on public.agent_conversations to authenticated;

create table if not exists public.agent_messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.agent_conversations (id) on delete cascade,
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  role text not null check (role in ('user', 'assistant')),
  content text not null check (char_length(content) <= 20000),
  reply jsonb,
  tools_used jsonb,
  engine text check (engine is null or engine in ('llm', 'local')),
  model text check (model is null or char_length(model) <= 100),
  input_tokens integer check (input_tokens is null or input_tokens >= 0),
  output_tokens integer check (output_tokens is null or output_tokens >= 0),
  cache_read_tokens integer check (cache_read_tokens is null or cache_read_tokens >= 0),
  latency_ms integer check (latency_ms is null or latency_ms >= 0),
  created_at timestamptz not null default now()
);
comment on table public.agent_messages is 'Mensagens das conversas com o Assistente VYZ, incluindo ferramentas usadas, tokens e latência.';

create index if not exists agent_messages_conversation_idx
  on public.agent_messages (conversation_id, created_at asc);
create index if not exists agent_messages_workspace_idx
  on public.agent_messages (workspace_id, created_at desc);

alter table public.agent_messages enable row level security;

drop policy if exists "agent_messages: usuario le proprias" on public.agent_messages;
create policy "agent_messages: usuario le proprias" on public.agent_messages
  for select to authenticated
  using (user_id = (select auth.uid()) and workspace_id in (select private.workspace_ids()));

drop policy if exists "agent_messages: usuario cria proprias" on public.agent_messages;
create policy "agent_messages: usuario cria proprias" on public.agent_messages
  for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and workspace_id in (select private.workspace_ids())
    and exists (
      select 1 from public.agent_conversations c
      where c.id = conversation_id
        and c.workspace_id = workspace_id
        and c.user_id = (select auth.uid())
    )
  );

drop policy if exists "agent_messages: usuario apaga proprias" on public.agent_messages;
create policy "agent_messages: usuario apaga proprias" on public.agent_messages
  for delete to authenticated
  using (user_id = (select auth.uid()) and workspace_id in (select private.workspace_ids()));

grant select, insert, delete on public.agent_messages to authenticated;
