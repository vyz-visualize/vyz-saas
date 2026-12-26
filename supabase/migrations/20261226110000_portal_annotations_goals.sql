-- =============================================================================
-- VYZ · Portal do Cliente Completo
--
-- 1. dashboard_annotations: timeline de anotações e marcos por dashboard
-- 2. dashboard_goals: metas compartilhadas (verba, leads, CPA, ROAS, etc.)
-- 3. project_groups & project_group_items: grupos de unidades/franquias para
--    visão consolidada no painel (/painel/grupos)
-- =============================================================================

create table if not exists public.dashboard_annotations (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  dashboard_id uuid not null references public.dashboards (id) on delete cascade,
  event_date date not null,
  title text not null check (char_length(trim(title)) between 1 and 140),
  note text not null default '' check (char_length(note) <= 2000),
  category text not null default 'milestone'
    check (category in ('milestone', 'campaign', 'budget', 'creative', 'site', 'other')),
  visible_to_client boolean not null default true,
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

comment on table public.dashboard_annotations is
  'Timeline de anotações e marcos de um dashboard, com controle de visibilidade no Portal do Cliente.';

create index if not exists dashboard_annotations_dash_date_idx
  on public.dashboard_annotations (dashboard_id, event_date desc, created_at desc);

create index if not exists dashboard_annotations_ws_idx
  on public.dashboard_annotations (workspace_id);

drop trigger if exists dashboard_annotations_updated_at on public.dashboard_annotations;
create trigger dashboard_annotations_updated_at
  before update on public.dashboard_annotations
  for each row execute function private.touch_updated_at();

alter table public.dashboard_annotations enable row level security;

drop policy if exists "dashboard_annotations: viewer le" on public.dashboard_annotations;
create policy "dashboard_annotations: viewer le" on public.dashboard_annotations
  for select to authenticated
  using (workspace_id in (select private.workspace_ids('viewer')));

drop policy if exists "dashboard_annotations: member cria" on public.dashboard_annotations;
create policy "dashboard_annotations: member cria" on public.dashboard_annotations
  for insert to authenticated
  with check (workspace_id in (select private.workspace_ids('member')));

drop policy if exists "dashboard_annotations: member atualiza" on public.dashboard_annotations;
create policy "dashboard_annotations: member atualiza" on public.dashboard_annotations
  for update to authenticated
  using (workspace_id in (select private.workspace_ids('member')))
  with check (workspace_id in (select private.workspace_ids('member')));

drop policy if exists "dashboard_annotations: member apaga" on public.dashboard_annotations;
create policy "dashboard_annotations: member apaga" on public.dashboard_annotations
  for delete to authenticated
  using (workspace_id in (select private.workspace_ids('member')));

grant select, insert, update, delete on public.dashboard_annotations to authenticated;

-- -----------------------------------------------------------------------------
-- Metas compartilhadas por dashboard
-- -----------------------------------------------------------------------------
create table if not exists public.dashboard_goals (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  dashboard_id uuid not null references public.dashboards (id) on delete cascade,
  metric text not null
    check (metric in ('spend', 'leads', 'conversions', 'revenue', 'cpa', 'roas', 'ctr', 'clicks')),
  label text not null default '' check (char_length(label) <= 100),
  target_value numeric not null check (target_value > 0),
  period text not null default 'monthly'
    check (period in ('weekly', 'monthly', 'quarterly', 'custom')),
  visible_to_client boolean not null default true,
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

comment on table public.dashboard_goals is
  'Metas compartilhadas por dashboard com barra de progresso no painel e no Portal do Cliente.';

create index if not exists dashboard_goals_dash_idx
  on public.dashboard_goals (dashboard_id, created_at desc);

create index if not exists dashboard_goals_ws_idx
  on public.dashboard_goals (workspace_id);

drop trigger if exists dashboard_goals_updated_at on public.dashboard_goals;
create trigger dashboard_goals_updated_at
  before update on public.dashboard_goals
  for each row execute function private.touch_updated_at();

alter table public.dashboard_goals enable row level security;

drop policy if exists "dashboard_goals: viewer le" on public.dashboard_goals;
create policy "dashboard_goals: viewer le" on public.dashboard_goals
  for select to authenticated
  using (workspace_id in (select private.workspace_ids('viewer')));

drop policy if exists "dashboard_goals: member cria" on public.dashboard_goals;
create policy "dashboard_goals: member cria" on public.dashboard_goals
  for insert to authenticated
  with check (workspace_id in (select private.workspace_ids('member')));

drop policy if exists "dashboard_goals: member atualiza" on public.dashboard_goals;
create policy "dashboard_goals: member atualiza" on public.dashboard_goals
  for update to authenticated
  using (workspace_id in (select private.workspace_ids('member')))
  with check (workspace_id in (select private.workspace_ids('member')));

drop policy if exists "dashboard_goals: member apaga" on public.dashboard_goals;
create policy "dashboard_goals: member apaga" on public.dashboard_goals
  for delete to authenticated
  using (workspace_id in (select private.workspace_ids('member')));

grant select, insert, update, delete on public.dashboard_goals to authenticated;

-- -----------------------------------------------------------------------------
-- Grupos de unidades / franquias (visão consolidada)
-- -----------------------------------------------------------------------------
create table if not exists public.project_groups (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  name text not null check (char_length(trim(name)) between 1 and 100),
  description text not null default '' check (char_length(description) <= 400),
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists project_groups_ws_idx
  on public.project_groups (workspace_id, created_at desc);

drop trigger if exists project_groups_updated_at on public.project_groups;
create trigger project_groups_updated_at
  before update on public.project_groups
  for each row execute function private.touch_updated_at();

alter table public.project_groups enable row level security;

drop policy if exists "project_groups: viewer le" on public.project_groups;
create policy "project_groups: viewer le" on public.project_groups
  for select to authenticated
  using (workspace_id in (select private.workspace_ids('viewer')));

drop policy if exists "project_groups: member cria" on public.project_groups;
create policy "project_groups: member cria" on public.project_groups
  for insert to authenticated
  with check (workspace_id in (select private.workspace_ids('member')));

drop policy if exists "project_groups: member atualiza" on public.project_groups;
create policy "project_groups: member atualiza" on public.project_groups
  for update to authenticated
  using (workspace_id in (select private.workspace_ids('member')))
  with check (workspace_id in (select private.workspace_ids('member')));

drop policy if exists "project_groups: member apaga" on public.project_groups;
create policy "project_groups: member apaga" on public.project_groups
  for delete to authenticated
  using (workspace_id in (select private.workspace_ids('member')));

grant select, insert, update, delete on public.project_groups to authenticated;

create table if not exists public.project_group_items (
  group_id uuid not null references public.project_groups (id) on delete cascade,
  project_id uuid not null references public.projects (id) on delete cascade,
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (group_id, project_id)
);

create index if not exists project_group_items_ws_idx
  on public.project_group_items (workspace_id, project_id);

alter table public.project_group_items enable row level security;

drop policy if exists "project_group_items: viewer le" on public.project_group_items;
create policy "project_group_items: viewer le" on public.project_group_items
  for select to authenticated
  using (workspace_id in (select private.workspace_ids('viewer')));

drop policy if exists "project_group_items: member cria" on public.project_group_items;
create policy "project_group_items: member cria" on public.project_group_items
  for insert to authenticated
  with check (workspace_id in (select private.workspace_ids('member')));

drop policy if exists "project_group_items: member apaga" on public.project_group_items;
create policy "project_group_items: member apaga" on public.project_group_items
  for delete to authenticated
  using (workspace_id in (select private.workspace_ids('member')));

grant select, insert, delete on public.project_group_items to authenticated;
