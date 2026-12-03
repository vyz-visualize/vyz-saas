-- =============================================================================
-- VYZ · Acesso do cliente pelo app e preferências de notificação
--
-- Quem contrata o VYZ (o parceiro) compartilha um dashboard com o cliente dele
-- e, na mesma hora, gera o login do cliente no app. O cliente baixa o app,
-- entra e vê só aquele dashboard, com os destaques dele.
--
--   share_links.client_user_id   a pessoa (conta do VYZ) que abre este compartilhamento
--                                pelo app. O compartilhamento continua sendo "um por
--                                pessoa": o mesmo registro vale para o link do navegador
--                                e para o app, e as visitas dos dois caem em share_visits
--                                (aba Acessos). Revogar o link tira o acesso do app.
--   share_links.client_email     e-mail usado no login do cliente (para a lista de quem
--                                tem acesso, sem ler o perfil de quem não é da equipe).
--   notification_preferences     o que cada pessoa quer receber por push.
--
-- O cliente NÃO entra em workspace_members: não gasta usuário do plano e não lê nada da
-- organização. Ele não tem política de leitura em nenhuma tabela: o servidor confere o
-- compartilhamento (ativo, não expirado, organização com plano) e só então lê o dashboard
-- com a chave de serviço, como já faz no link público. Vale em todos os planos.
-- =============================================================================

-- ---- acesso pelo app ------------------------------------------------------------------------

alter table public.share_links
  add column client_user_id uuid references auth.users (id) on delete set null,
  add column client_email text check (client_email is null or (char_length(client_email) between 3 and 254 and client_email = lower(client_email)));
comment on column public.share_links.client_user_id is 'Conta que abre este compartilhamento pelo app (cliente do parceiro). Nulo = só o link do navegador.';
comment on column public.share_links.client_email is 'E-mail do login do cliente no app, guardado na criação do acesso.';

-- as telas do cliente partem da pessoa
create index share_links_client_idx on public.share_links (client_user_id) where client_user_id is not null;
-- uma pessoa, um acesso vivo por dashboard
create unique index share_links_client_unique on public.share_links (dashboard_id, client_user_id) where client_user_id is not null and revoked_at is null;

-- sem grant de coluna para authenticated: client_user_id e client_email só o servidor grava,
-- depois de conferir que quem pede edita o dashboard.

-- ---- preferências de notificação ------------------------------------------------------------

create table public.notification_preferences (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  digest boolean not null default true,
  attention boolean not null default true,
  wins boolean not null default true,
  ideas boolean not null default true,
  tasks boolean not null default true,
  client_activity boolean not null default true,
  weekdays_only boolean not null default false,
  muted_dashboard_ids uuid[] not null default '{}' check (cardinality(muted_dashboard_ids) <= 200),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
comment on table public.notification_preferences is 'O que cada pessoa recebe por push no app. Sem linha = tudo ligado (os padrões das colunas).';
comment on column public.notification_preferences.digest is 'Resumo da manhã: o destaque mais importante do dia.';
comment on column public.notification_preferences.attention is 'Destaques de atenção (quedas, verba sem resultado) entram nas notificações.';
comment on column public.notification_preferences.wins is 'Destaques do que vai bem entram nas notificações.';
comment on column public.notification_preferences.ideas is 'Oportunidades entram nas notificações.';
comment on column public.notification_preferences.tasks is 'Aviso quando o VYZ cria tarefas novas no A Fazer.';
comment on column public.notification_preferences.client_activity is 'Aviso quando um cliente abre um dashboard compartilhado.';
comment on column public.notification_preferences.weekdays_only is 'Não mandar no sábado e no domingo.';
comment on column public.notification_preferences.muted_dashboard_ids is 'Dashboards silenciados: nada deles vira notificação.';

alter table public.notification_preferences enable row level security;

-- cada pessoa só vê e grava as próprias preferências
create policy "notification_preferences: ler as proprias" on public.notification_preferences
  for select to authenticated
  using (user_id = (select auth.uid()));
create policy "notification_preferences: gravar as proprias" on public.notification_preferences
  for insert to authenticated
  with check (user_id = (select auth.uid()));
create policy "notification_preferences: editar as proprias" on public.notification_preferences
  for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

grant select on public.notification_preferences to authenticated;
grant insert (user_id, digest, attention, wins, ideas, tasks, client_activity, weekdays_only, muted_dashboard_ids) on public.notification_preferences to authenticated;
grant update (digest, attention, wins, ideas, tasks, client_activity, weekdays_only, muted_dashboard_ids) on public.notification_preferences to authenticated;

create trigger notification_preferences_touch before update on public.notification_preferences
  for each row execute function private.touch_updated_at();

-- ---- aviso "cliente abriu": uma vez por dia por compartilhamento -----------------------------

alter table public.share_links
  add column client_notified_on date;
comment on column public.share_links.client_notified_on is 'Último dia em que quem compartilhou foi avisado de uma visita (um aviso por dia por pessoa).';

-- Marca o aviso do dia. true = ainda não tinha sido avisado hoje (o servidor manda o push).
create function public.claim_share_visit_notice(p_link_id uuid, p_day date)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_rows integer;
begin
  update public.share_links
  set client_notified_on = p_day
  where id = p_link_id and revoked_at is null and (client_notified_on is null or client_notified_on < p_day);
  get diagnostics v_rows = row_count;
  return v_rows > 0;
end;
$$;
revoke all on function public.claim_share_visit_notice(uuid, date) from public, anon, authenticated;
grant execute on function public.claim_share_visit_notice(uuid, date) to service_role;
