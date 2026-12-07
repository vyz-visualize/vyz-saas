-- =============================================================================
-- VYZ · Páginas do dashboard: ocultar e páginas personalizadas
--
-- 1. Ocultar página (todos os planos): dashboard_pages.hidden. A página oculta continua no
--    dashboard (na lista do editor, com a ordem e os blocos dela) e some das abas do painel,
--    do link público e do PDF. Tem de sobrar pelo menos uma página visível.
--
-- 2. Página personalizada (Avançado e Personalizado): cinco vagas no catálogo
--    (personalizada-1 a personalizada-5), com plano mínimo Avançado. Cada uma é uma página
--    comum do dashboard, com o nome que a pessoa deu em dashboard_pages.title; os blocos
--    ficam em dashboards.layout, como os de qualquer aba. O plano é conferido pelo gatilho
--    de sempre (private.enforce_dashboard_page_rules: plan:page), que lê o plano mínimo da
--    página no catálogo. O limite por dashboard é o número de vagas (a chave da tabela não
--    deixa repetir a mesma vaga).
--
-- 3. set_dashboard_pages passa a receber as ocultas e os nomes, e troca as páginas pela
--    diferença: apaga as que saíram, atualiza as que ficam (posição, oculta, nome) e insere
--    só as novas. Assim ocultar, mostrar, renomear e reordenar não passam de novo pela regra
--    do plano (uma página que já era do dashboard fica), e página nova continua passando.
--    Quem chama só com os dois primeiros argumentos (como antes) continua funcionando.
--
-- O catálogo do código (PAGES em src/features/templates/pages.ts) traz as mesmas vagas e o
-- `npm run db:catalog` grava igual: o insert daqui só garante o banco sem depender dele.
-- =============================================================================

alter table public.dashboard_pages
  add column hidden boolean not null default false,
  add column title text;

alter table public.dashboard_pages
  add constraint dashboard_pages_title_check
    check (title is null or (title = btrim(title) and char_length(title) between 1 and 40)),
  -- página personalizada sempre tem nome; as outras nunca têm (o nome delas é o do catálogo)
  add constraint dashboard_pages_title_custom_only
    check ((page_type_id like 'personalizada-%') = (title is not null));

comment on column public.dashboard_pages.hidden is
  'Página oculta: continua no dashboard (editor), fora das abas do painel, do link público e do PDF. Todos os planos.';
comment on column public.dashboard_pages.title is
  'Nome da página personalizada (vagas personalizada-1 a personalizada-5), até 40 caracteres. Nulo nas outras páginas.';

-- quem já edita as páginas do dashboard (member+, pelas políticas existentes) também oculta e renomeia
grant update (hidden, title) on public.dashboard_pages to authenticated;

-- as cinco vagas no catálogo (plano mínimo: Avançado). Num banco sem os planos (testes), fica para o catálogo.
insert into public.dashboard_page_types (id, name, description, min_plan_id, template_only, is_soon)
select 'personalizada-' || n, 'Página personalizada',
       'Uma página em branco, com o nome que você der, para montar com os seus gráficos.',
       'avancado', false, false
from generate_series(1, 5) as n
where exists (select 1 from public.plans p where p.id = 'avancado')
on conflict (id) do update set
  name = excluded.name, description = excluded.description, min_plan_id = excluded.min_plan_id,
  template_only = excluded.template_only, is_soon = excluded.is_soon;

-- Troca as páginas de um dashboard (ordem, ocultas e nomes) numa transação, pela diferença.
-- p_hidden: as páginas ocultas (as que não estão em p_page_type_ids são ignoradas).
-- p_titles: {"personalizada-1": "Nome"}; sem o nome de uma página que já existe, fica o que estava.
drop function public.set_dashboard_pages(uuid, text[]);
create function public.set_dashboard_pages(
  p_dashboard_id uuid,
  p_page_type_ids text[],
  p_hidden text[] default '{}',
  p_titles jsonb default '{}'::jsonb
)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_ws uuid;
  v_hidden text[] := coalesce(p_hidden, '{}');
  v_titles jsonb := coalesce(p_titles, '{}'::jsonb);
begin
  select d.workspace_id into v_ws from public.dashboards d where d.id = p_dashboard_id;
  if v_ws is null then
    raise exception using errcode = 'P0001', message = 'dashboard:not_found';
  end if;
  if coalesce(array_length(p_page_type_ids, 1), 0) = 0 then
    raise exception using errcode = 'P0001', message = 'dashboard:no_pages';
  end if;
  if (select count(distinct t.id) from unnest(p_page_type_ids) as t (id)) <> array_length(p_page_type_ids, 1) then
    raise exception using errcode = 'P0001', message = 'dashboard:duplicate_page', hint = 'A mesma página aparece duas vezes.';
  end if;
  if not exists (select 1 from unnest(p_page_type_ids) as t (id) where t.id <> all (v_hidden)) then
    raise exception using errcode = 'P0001', message = 'dashboard:no_visible_page', hint = 'Deixe pelo menos uma página visível.';
  end if;

  -- as que saíram
  delete from public.dashboard_pages dp
  where dp.dashboard_id = p_dashboard_id and dp.page_type_id <> all (p_page_type_ids);

  -- as que ficam: posição, oculta e nome. Não passam de novo pela regra do plano (o gatilho
  -- só olha página nova ou trocada): uma página de um plano anterior continua no dashboard.
  -- Só as linhas que mudam de fato são gravadas (o histórico não ganha linha à toa).
  update public.dashboard_pages dp
  set position = n.position, hidden = n.hidden, title = n.title
  from (
    select t.page_type_id,
           (t.ord - 1)::smallint as position,
           t.page_type_id = any (v_hidden) as hidden,
           case
             when t.page_type_id like 'personalizada-%' then coalesce(nullif(btrim(v_titles ->> t.page_type_id), ''), cur.title)
           end as title
    from unnest(p_page_type_ids) with ordinality as t (page_type_id, ord)
    join public.dashboard_pages cur on cur.dashboard_id = p_dashboard_id and cur.page_type_id = t.page_type_id
  ) n
  where dp.dashboard_id = p_dashboard_id and dp.page_type_id = n.page_type_id
    and (dp.position, dp.hidden, dp.title) is distinct from (n.position, n.hidden, n.title);

  -- página personalizada nova precisa de nome
  if exists (
    select 1 from unnest(p_page_type_ids) as t (id)
    where t.id like 'personalizada-%'
      and nullif(btrim(v_titles ->> t.id), '') is null
      and not exists (select 1 from public.dashboard_pages dp where dp.dashboard_id = p_dashboard_id and dp.page_type_id = t.id)
  ) then
    raise exception using errcode = 'P0001', message = 'dashboard:page_title', hint = 'Dê um nome à página personalizada.';
  end if;

  -- as novas (aqui o gatilho confere o plano: plan:page)
  insert into public.dashboard_pages (workspace_id, dashboard_id, page_type_id, position, hidden, title)
  select v_ws, p_dashboard_id, t.page_type_id, (t.ord - 1)::smallint, t.page_type_id = any (v_hidden),
         case when t.page_type_id like 'personalizada-%' then btrim(v_titles ->> t.page_type_id) end
  from unnest(p_page_type_ids) with ordinality as t (page_type_id, ord)
  where not exists (
    select 1 from public.dashboard_pages dp where dp.dashboard_id = p_dashboard_id and dp.page_type_id = t.page_type_id
  );
end;
$$;
revoke all on function public.set_dashboard_pages(uuid, text[], text[], jsonb) from public, anon;
grant execute on function public.set_dashboard_pages(uuid, text[], text[], jsonb) to authenticated, service_role;
