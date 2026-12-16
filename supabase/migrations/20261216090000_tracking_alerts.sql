-- =============================================================================
-- VYZ · Alertas de rastreamento (pixel e coleta de eventos)
--
-- O VYZ avisa o gestor quando os números indicam erro no pixel ou na coleta de eventos
-- (ex.: vendas sem valor, cliques normais e zero vendas, mais vendas que checkouts).
--
--   tracking_alerts   um alerta por problema e lugar (regra + conta + campanha + pixel +
--                     evento). Abre na primeira verificação que dispara (first_seen),
--                     atualiza last_seen enquanto continua e resolve sozinho (resolved_at)
--                     quando a regra para de disparar. Um único aberto por identidade.
--   tracking_checks   a última verificação de cada organização: a do cron (last_run_at) e
--                     a do botão "Verificar agora" (last_manual_at, no máximo 1 a cada 15 min).
--   dashboards.show_tracking_alerts
--                     o selo "Rastreamento" é interno do gestor: não aparece no modo
--                     Apresentar nem no link do cliente, a não ser com esta opção ligada.
--
-- Escrita só pelo servidor (service_role). Leitura: membros da organização, só das contas a
-- que têm acesso (mesma regra das contas de anúncio).
-- =============================================================================

create table public.tracking_alerts (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  ad_account_id uuid not null,
  campaign_id uuid references public.ad_campaigns (id) on delete cascade,
  pixel_id text check (pixel_id is null or pixel_id ~ '^[0-9]{1,32}$'),
  event text check (event is null or char_length(event) between 1 and 100),
  rule text not null check (rule ~ '^[AB][0-9]+_[a-z_]{1,40}$'),
  severity text not null check (severity in ('high', 'medium', 'low')),
  since date not null,
  details jsonb not null default '{}'::jsonb check (jsonb_typeof(details) = 'object' and pg_column_size(details) <= 8192),
  first_seen timestamptz not null default now(),
  last_seen timestamptz not null default now(),
  resolved_at timestamptz,
  notified_at timestamptz,
  foreign key (workspace_id, ad_account_id) references public.ad_accounts (workspace_id, id) on delete cascade,
  check (last_seen >= first_seen),
  check (resolved_at is null or resolved_at >= first_seen)
);
comment on table public.tracking_alerts is 'Alertas de rastreamento (pixel e coleta de eventos). Um aberto por identidade; resolve sozinho quando a regra para de disparar. Escrita só pelo servidor.';
comment on column public.tracking_alerts.rule is 'Regra: B… (inconsistência nos números sincronizados) ou A… (saúde do pixel, dados da Meta).';
comment on column public.tracking_alerts.since is 'Desde quando, pelos dados (primeiro dia da sequência), não a hora em que o VYZ viu.';
comment on column public.tracking_alerts.details is 'Os números que dispararam a regra; o texto para o gestor é montado na tela.';
comment on column public.tracking_alerts.notified_at is 'Quando foi avisado pelo WhatsApp (template vyz_alerta). Nulo = não avisado; o envio ainda não está ligado.';

-- sem duplicar: um único alerta aberto por regra + conta + campanha + pixel + evento
create unique index tracking_alerts_open_key on public.tracking_alerts
  (workspace_id, rule, ad_account_id, coalesce(campaign_id, '00000000-0000-0000-0000-000000000000'::uuid), coalesce(pixel_id, ''), coalesce(event, ''))
  where resolved_at is null;
create index tracking_alerts_account_idx on public.tracking_alerts (ad_account_id, resolved_at);
create index tracking_alerts_workspace_idx on public.tracking_alerts (workspace_id, last_seen desc);

alter table public.tracking_alerts enable row level security;

create policy "tracking_alerts: membros leem" on public.tracking_alerts
  for select to authenticated using (workspace_id in (select private.workspace_ids()));
create policy "tracking_alerts: so das contas do usuario" on public.tracking_alerts as restrictive for all to authenticated
  using (ad_account_id in (select private.ad_account_ids()));
grant select on public.tracking_alerts to authenticated;

create table public.tracking_checks (
  workspace_id uuid primary key references public.workspaces (id) on delete cascade,
  last_run_at timestamptz,
  last_manual_at timestamptz
);
comment on table public.tracking_checks is 'Última verificação de rastreamento por organização: a automática (depois da sincronização) e a do botão "Verificar agora" (1 a cada 15 min).';

alter table public.tracking_checks enable row level security;

create policy "tracking_checks: membros leem" on public.tracking_checks
  for select to authenticated using (workspace_id in (select private.workspace_ids()));
grant select on public.tracking_checks to authenticated;

alter table public.dashboards
  add column show_tracking_alerts boolean not null default false;
comment on column public.dashboards.show_tracking_alerts is 'Mostra o selo "Rastreamento" também no modo Apresentar e no link do cliente (padrão: só para o gestor).';

grant update (show_tracking_alerts) on public.dashboards to authenticated;
