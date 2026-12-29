-- =============================================================================
-- VYZ · WhatsApp: um cadastro por telefone em cada espaço
--
-- Antes: unique (workspace_id, phone) em public.whatsapp_recipients fazia o mesmo
-- telefone existir uma única vez por organização e receber UMA mensagem
-- consolidada de vários espaços (ex.: "Loja da Ana +1").
--
-- Agora: o mesmo telefone pode ter um cadastro em cada espaço e recebe uma
-- mensagem separada por espaço, identificada pelo nome do espaço.
--
-- Modelagem:
--   * nova coluna project_id (o espaço do cadastro).
--   * scope = 'projects'    -> project_id obrigatório e project_ids = [project_id].
--   * scope = 'dashboards'  -> todos os dashboards pertencem ao mesmo espaço;
--                              project_id = esse espaço.
--   * scope = 'organization'-> project_id nulo.
--   * unicidade por espaço: unique (workspace_id, project_id, phone) parcial
--     quando project_id não é nulo (cobre 'projects' e 'dashboards').
--   * unicidade do escopo organização: unique (workspace_id, phone) parcial
--     quando scope = 'organization'.
--   * índice não único (workspace_id, phone) para o webhook (PARAR/VOLTAR/código).
--
-- Um gatilho BEFORE INSERT/UPDATE mantém project_id coerente com project_ids e
-- dashboard_ids, inclusive para código antigo que ainda não conhece a coluna.
--
-- Backfill (seguro com dados): cadastros com vários espaços são divididos em um
-- cadastro por espaço (o original fica com o primeiro espaço; os demais viram
-- cópias com o mesmo status/consentimento). Duplicatas resultantes são
-- desduplicadas antes de criar os índices únicos.
--
-- Idempotente: pode ser executada mais de uma vez sem erro.
-- NÃO aplicada em produção por este PR.
-- =============================================================================

-- 1. Coluna do espaço
alter table public.whatsapp_recipients
  add column if not exists project_id uuid;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'whatsapp_recipients_project_id_fkey'
      and conrelid = 'public.whatsapp_recipients'::regclass
  ) then
    alter table public.whatsapp_recipients
      add constraint whatsapp_recipients_project_id_fkey
      foreign key (project_id) references public.projects (id) on delete cascade;
  end if;
end $$;

comment on column public.whatsapp_recipients.project_id is
  'Espaço (projects.id) do cadastro. Um cadastro por telefone em cada espaço. Nulo apenas quando scope = organization.';

-- 2. Remove a unicidade antiga (um telefone por organização)
alter table public.whatsapp_recipients
  drop constraint if exists whatsapp_recipients_workspace_id_phone_key;

-- 3. Backfill: divide cadastros com vários espaços em um cadastro por espaço
do $$
declare
  rec record;
  spaces uuid[];
  keep uuid;
  extra uuid;
  new_id uuid;
  dash_ids uuid[];
begin
  -- 3a. Escopo "projects" com mais de um espaço
  for rec in
    select r.*
    from public.whatsapp_recipients r
    where r.scope = 'projects'
      and coalesce(array_length(r.project_ids, 1), 0) > 1
  loop
    select array_agg(p.id order by p.ord)
      into spaces
    from (
      select distinct on (u.pid) u.pid as id, u.ord
      from unnest(rec.project_ids) with ordinality as u(pid, ord)
      join public.projects p on p.id = u.pid and p.workspace_id = rec.workspace_id
      order by u.pid, u.ord
    ) p;

    if spaces is null or array_length(spaces, 1) is null then
      continue;
    end if;

    keep := spaces[1];
    update public.whatsapp_recipients
      set project_id = keep,
          project_ids = array[keep],
          portal_dashboard_id = case
            when portal_dashboard_id is null then null
            when exists (select 1 from public.dashboards d where d.id = portal_dashboard_id and d.project_id = keep) then portal_dashboard_id
            else null
          end
      where id = rec.id;

    -- portal que não pertence ao espaço mantido: revoga o link dedicado do original
    if rec.portal_dashboard_id is not null
       and not exists (select 1 from public.dashboards d where d.id = rec.portal_dashboard_id and d.project_id = keep) then
      update public.whatsapp_recipients
        set portal_share_link_id = null,
            portal_token_enc = null,
            blocks = array_remove(blocks, 'portal')
        where id = rec.id;
      if rec.portal_share_link_id is not null then
        update public.share_links set revoked_at = now()
          where id = rec.portal_share_link_id and revoked_at is null;
      end if;
    end if;

    foreach extra in array spaces[2:array_length(spaces, 1)]
    loop
      insert into public.whatsapp_recipients (
        workspace_id, created_by, updated_by, kind, name, phone, notes, scope,
        project_id, project_ids, dashboard_ids, reports, blocks,
        portal_dashboard_id, portal_share_link_id, portal_token_enc, audio_summary,
        status, verification_method, consent_declared_by, consent_declared_at,
        verified_at, opted_in_at, opt_in_source, opted_out_at, opt_out_reason,
        paused, paused_at, paused_by, welcome_sent_at, last_sent_at, last_sent_kind,
        last_sent_status, last_error, invite_sent_at, invite_expires_at, created_at
      ) values (
        rec.workspace_id, rec.created_by, rec.updated_by, rec.kind, rec.name, rec.phone, rec.notes, 'projects',
        extra, array[extra], '{}'::uuid[], rec.reports, array_remove(rec.blocks, 'portal'),
        null, null, null, rec.audio_summary,
        rec.status, rec.verification_method, rec.consent_declared_by, rec.consent_declared_at,
        rec.verified_at, rec.opted_in_at, rec.opt_in_source, rec.opted_out_at, rec.opt_out_reason,
        rec.paused, rec.paused_at, rec.paused_by, rec.welcome_sent_at, rec.last_sent_at, rec.last_sent_kind,
        rec.last_sent_status, rec.last_error, rec.invite_sent_at, rec.invite_expires_at, rec.created_at
      )
      returning id into new_id;

      insert into public.whatsapp_recipient_events (workspace_id, recipient_id, actor_id, event_type, source, phone, details)
      values (rec.workspace_id, new_id, null, 'created', 'api', rec.phone,
        jsonb_build_object('migration', 'whatsapp_recipient_per_space', 'split_from_recipient_id', rec.id, 'project_id', extra));
    end loop;

    insert into public.whatsapp_recipient_events (workspace_id, recipient_id, actor_id, event_type, source, phone, details)
    values (rec.workspace_id, rec.id, null, 'updated', 'api', rec.phone,
      jsonb_build_object('migration', 'whatsapp_recipient_per_space', 'previous_project_ids', to_jsonb(rec.project_ids), 'project_id', keep));
  end loop;

  -- 3b. Escopo "dashboards" cujos dashboards pertencem a mais de um espaço
  for rec in
    select r.*
    from public.whatsapp_recipients r
    where r.scope = 'dashboards'
      and (
        select count(distinct d.project_id)
        from public.dashboards d
        where d.id = any (r.dashboard_ids) and d.project_id is not null
      ) > 1
  loop
    select array_agg(s.pid order by s.first_ord)
      into spaces
    from (
      select d.project_id as pid, min(u.ord) as first_ord
      from unnest(rec.dashboard_ids) with ordinality as u(did, ord)
      join public.dashboards d on d.id = u.did and d.workspace_id = rec.workspace_id
      join public.projects p on p.id = d.project_id
      where d.project_id is not null
      group by d.project_id
    ) s;

    keep := spaces[1];
    select array_agg(u.did order by u.ord) into dash_ids
    from unnest(rec.dashboard_ids) with ordinality as u(did, ord)
    join public.dashboards d on d.id = u.did
    where d.project_id = keep;

    update public.whatsapp_recipients
      set project_id = keep,
          project_ids = array[keep],
          dashboard_ids = coalesce(dash_ids, '{}'::uuid[]),
          portal_dashboard_id = case when portal_dashboard_id = any (coalesce(dash_ids, '{}'::uuid[])) then portal_dashboard_id else null end
      where id = rec.id;

    if rec.portal_dashboard_id is not null and not (rec.portal_dashboard_id = any (coalesce(dash_ids, '{}'::uuid[]))) then
      update public.whatsapp_recipients
        set portal_share_link_id = null, portal_token_enc = null, blocks = array_remove(blocks, 'portal')
        where id = rec.id;
      if rec.portal_share_link_id is not null then
        update public.share_links set revoked_at = now()
          where id = rec.portal_share_link_id and revoked_at is null;
      end if;
    end if;

    foreach extra in array spaces[2:array_length(spaces, 1)]
    loop
      select array_agg(u.did order by u.ord) into dash_ids
      from unnest(rec.dashboard_ids) with ordinality as u(did, ord)
      join public.dashboards d on d.id = u.did
      where d.project_id = extra;

      insert into public.whatsapp_recipients (
        workspace_id, created_by, updated_by, kind, name, phone, notes, scope,
        project_id, project_ids, dashboard_ids, reports, blocks,
        portal_dashboard_id, portal_share_link_id, portal_token_enc, audio_summary,
        status, verification_method, consent_declared_by, consent_declared_at,
        verified_at, opted_in_at, opt_in_source, opted_out_at, opt_out_reason,
        paused, paused_at, paused_by, welcome_sent_at, last_sent_at, last_sent_kind,
        last_sent_status, last_error, invite_sent_at, invite_expires_at, created_at
      ) values (
        rec.workspace_id, rec.created_by, rec.updated_by, rec.kind, rec.name, rec.phone, rec.notes, 'dashboards',
        extra, array[extra], coalesce(dash_ids, '{}'::uuid[]), rec.reports, array_remove(rec.blocks, 'portal'),
        null, null, null, rec.audio_summary,
        rec.status, rec.verification_method, rec.consent_declared_by, rec.consent_declared_at,
        rec.verified_at, rec.opted_in_at, rec.opt_in_source, rec.opted_out_at, rec.opt_out_reason,
        rec.paused, rec.paused_at, rec.paused_by, rec.welcome_sent_at, rec.last_sent_at, rec.last_sent_kind,
        rec.last_sent_status, rec.last_error, rec.invite_sent_at, rec.invite_expires_at, rec.created_at
      )
      returning id into new_id;

      insert into public.whatsapp_recipient_events (workspace_id, recipient_id, actor_id, event_type, source, phone, details)
      values (rec.workspace_id, new_id, null, 'created', 'api', rec.phone,
        jsonb_build_object('migration', 'whatsapp_recipient_per_space', 'split_from_recipient_id', rec.id, 'project_id', extra));
    end loop;
  end loop;
end $$;

-- 4. Backfill simples: um único espaço em project_ids
update public.whatsapp_recipients r
  set project_id = r.project_ids[1]
  where r.project_id is null
    and r.scope = 'projects'
    and coalesce(array_length(r.project_ids, 1), 0) = 1
    and exists (select 1 from public.projects p where p.id = r.project_ids[1] and p.workspace_id = r.workspace_id);

-- 4b. Escopo dashboards de um único espaço
update public.whatsapp_recipients r
  set project_id = s.pid
  from (
    select r2.id, (array_agg(distinct d.project_id))[1] as pid
    from public.whatsapp_recipients r2
    join public.dashboards d on d.id = any (r2.dashboard_ids) and d.workspace_id = r2.workspace_id
    join public.projects p on p.id = d.project_id
    where r2.scope = 'dashboards' and r2.project_id is null and d.project_id is not null
    group by r2.id
    having count(distinct d.project_id) = 1
  ) s
  where r.id = s.id;

-- 4c. Mantém project_ids coerente com project_id
update public.whatsapp_recipients
  set project_ids = array[project_id]
  where project_id is not null
    and scope in ('projects', 'dashboards')
    and project_ids is distinct from array[project_id];

update public.whatsapp_recipients
  set project_id = null
  where scope = 'organization' and project_id is not null;

-- 5. Desduplicação defensiva antes dos índices únicos (mantém o mais antigo;
--    empate: ativo > pendente > demais). Duplicatas são removidas com evento.
do $$
declare
  dup record;
begin
  for dup in
    select id, workspace_id, phone, project_id, scope
    from (
      select r.id, r.workspace_id, r.phone, r.project_id, r.scope,
        row_number() over (
          partition by r.workspace_id, r.phone, coalesce(r.project_id::text, 'org:' || r.scope)
          order by case r.status when 'active' then 0 when 'pending' then 1 else 2 end, r.created_at, r.id
        ) as rn
      from public.whatsapp_recipients r
      where r.project_id is not null or r.scope = 'organization'
    ) x
    where rn > 1
  loop
    insert into public.whatsapp_recipient_events (workspace_id, recipient_id, actor_id, event_type, source, phone, details)
    values (dup.workspace_id, dup.id, null, 'deleted', 'api', dup.phone,
      jsonb_build_object('migration', 'whatsapp_recipient_per_space', 'reason', 'duplicate_phone_space', 'project_id', dup.project_id));
    if exists (select 1 from public.whatsapp_recipients where id = dup.id and portal_share_link_id is not null) then
      update public.share_links s set revoked_at = now()
        from public.whatsapp_recipients r
        where r.id = dup.id and s.id = r.portal_share_link_id and s.revoked_at is null;
    end if;
    delete from public.whatsapp_recipients where id = dup.id;
  end loop;
end $$;

-- 6. Gatilho de coerência do espaço
create or replace function private.whatsapp_recipients_sync_space()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_projects uuid[];
begin
  if new.scope = 'organization' then
    new.project_id := null;
    return new;
  end if;

  if new.scope = 'projects' then
    -- código antigo pode enviar só project_ids; código novo envia project_id
    if new.project_id is null and coalesce(array_length(new.project_ids, 1), 0) >= 1 then
      new.project_id := new.project_ids[1];
    elsif tg_op = 'UPDATE'
      and new.project_id is not distinct from old.project_id
      and coalesce(array_length(new.project_ids, 1), 0) = 1
      and new.project_ids[1] is distinct from new.project_id then
      -- edição que trocou o espaço apenas via project_ids
      new.project_id := new.project_ids[1];
    end if;

    if new.project_id is null then
      raise exception 'validation:whatsapp_space_required' using hint = 'Escolha o espaço deste destinatário.';
    end if;
    if coalesce(array_length(new.project_ids, 1), 0) > 1 then
      raise exception 'validation:whatsapp_one_space_per_recipient' using hint = 'Cada cadastro de WhatsApp vale para um único espaço.';
    end if;
    new.project_ids := array[new.project_id];
    return new;
  end if;

  if new.scope = 'dashboards' then
    select array_agg(distinct d.project_id)
      into v_projects
    from public.dashboards d
    where d.id = any (new.dashboard_ids)
      and d.workspace_id = new.workspace_id
      and d.project_id is not null;

    if v_projects is null or array_length(v_projects, 1) <> 1 then
      raise exception 'validation:whatsapp_dashboards_same_space' using hint = 'Os dashboards deste destinatário precisam pertencer a um único espaço.';
    end if;
    new.project_id := v_projects[1];
    new.project_ids := array[new.project_id];
    return new;
  end if;

  return new;
end;
$$;

revoke all on function private.whatsapp_recipients_sync_space() from public, anon, authenticated;

drop trigger if exists whatsapp_recipients_sync_space on public.whatsapp_recipients;
create trigger whatsapp_recipients_sync_space
  before insert or update of scope, project_id, project_ids, dashboard_ids, workspace_id
  on public.whatsapp_recipients
  for each row execute function private.whatsapp_recipients_sync_space();

-- 7. Índices
-- Um cadastro por telefone em cada espaço (escopos projects e dashboards)
create unique index if not exists whatsapp_recipients_space_phone_uidx
  on public.whatsapp_recipients (workspace_id, project_id, phone)
  where project_id is not null;

-- Um cadastro por telefone com escopo da organização inteira
create unique index if not exists whatsapp_recipients_org_phone_uidx
  on public.whatsapp_recipients (workspace_id, phone)
  where scope = 'organization';

-- Busca por telefone dentro da organização (webhook, consentimento reaproveitado)
create index if not exists whatsapp_recipients_workspace_phone_idx
  on public.whatsapp_recipients (workspace_id, phone);

create index if not exists whatsapp_recipients_project_idx
  on public.whatsapp_recipients (project_id)
  where project_id is not null;

-- 8. Regras de preenchimento (só depois do backfill)
alter table public.whatsapp_recipients
  drop constraint if exists whatsapp_recipients_space_check;
alter table public.whatsapp_recipients
  add constraint whatsapp_recipients_space_check
  check (
    (scope = 'organization' and project_id is null)
    or (scope in ('projects', 'dashboards') and project_id is not null)
  ) not valid;

-- Valida apenas se não houver linha legada sem espaço resolvível (ex.: dashboards sem projeto).
do $$
begin
  if not exists (
    select 1 from public.whatsapp_recipients
    where not (
      (scope = 'organization' and project_id is null)
      or (scope in ('projects', 'dashboards') and project_id is not null)
    )
  ) then
    alter table public.whatsapp_recipients validate constraint whatsapp_recipients_space_check;
  else
    raise notice 'whatsapp_recipients_space_check mantida como NOT VALID: há cadastros legados sem espaço resolvível.';
  end if;
end $$;
