-- Logo por dashboard em todos os planos. A coluna dashboards.brand_logo_path já existia, mas o
-- gatilho do plano tratava a logo como marca própria (só no Personalizado). Agora quem edita o
-- dashboard põe a logo do cliente dele em qualquer plano; a cor só do dashboard e esconder a
-- marca VYZ continuam no Personalizado. A regra da pasta (dashboards_brand_logo_path_own_folder)
-- não muda: o caminho precisa estar na pasta da organização.

create or replace function private.enforce_dashboard_rules()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  e public.plan_entitlements%rowtype;
  v_count integer;
  v_template_rank smallint;
  v_template_changed boolean := tg_op = 'UPDATE' and new.template_id is distinct from old.template_id;
begin
  if tg_op = 'UPDATE' and not v_template_changed and not (
       (new.hide_vyz_brand and not old.hide_vyz_brand)
    or (new.brand_color is not null and new.brand_color is distinct from old.brand_color)
  ) then
    return new;
  end if;

  e := private.require_active_plan(new.workspace_id, 'dashboards');

  if tg_op = 'INSERT' then
    select count(*) into v_count from public.dashboards d where d.workspace_id = new.workspace_id;
    if v_count >= e.max_dashboards then
      raise exception using errcode = 'P0001', message = 'limit:dashboards',
        hint = format('Seu plano permite até %s dashboards.', e.max_dashboards);
    end if;
  end if;

  -- modelo novo (na criação ou na troca): ativo e dentro do plano
  if tg_op = 'INSERT' or v_template_changed then
    select p.rank into v_template_rank
    from public.dashboard_templates t join public.plans p on p.id = t.min_plan_id
    where t.id = new.template_id and t.is_active;
    if v_template_rank is null then
      raise exception using errcode = 'P0001', message = 'dashboard:template_unavailable';
    end if;
    if v_template_rank > private.plan_rank(e.plan_id) then
      raise exception using errcode = 'P0001', message = 'plan:template', hint = 'Este template é de um plano acima do seu.';
    end if;
  end if;

  -- cor só deste dashboard e esconder a marca VYZ: Personalizado. A logo vale em todos os planos.
  if (new.hide_vyz_brand or new.brand_color is not null) and not e.white_label then
    raise exception using errcode = 'P0001', message = 'plan:white_label', hint = 'Marca própria é do plano Personalizado.';
  end if;
  return new;
end;
$$;

-- a logo sai da lista de colunas que disparam a conferência do plano
drop trigger if exists dashboards_enforce_rules on public.dashboards;
create trigger dashboards_enforce_rules
  before insert or update of hide_vyz_brand, brand_color, template_id on public.dashboards
  for each row execute function private.enforce_dashboard_rules();

comment on column public.dashboards.brand_logo_path is 'Logo deste dashboard (a do cliente), no bucket brand-assets, na pasta da organização. Todos os planos. Sem ela, vale a logo do workspace (projects.logo_path) e depois a da organização.';
