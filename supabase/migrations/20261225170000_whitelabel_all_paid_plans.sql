-- Habilita White-Label (marca própria) em todos os planos pagos a partir do Básico.
-- Aguarda aprovação explícita do Gustavo antes de ser aplicada em produção.

update public.plan_entitlements
set
  white_label = true,
  updated_at = now()
where plan_id in ('base', 'pro', 'avancado', 'personalizado', 'lp_base', 'lp_pro', 'lp_avancado');

create or replace function private.enforce_workspace_brand_rules()
returns trigger
language plpgsql
security definer
set search_path to ''
as $function$
declare
  e public.plan_entitlements%rowtype;
begin
  if new.hide_vyz_brand and not old.hide_vyz_brand then
    e := private.require_active_plan(new.id);
    if not e.white_label then
      raise exception using
        errcode = 'P0001',
        message = 'plan:white_label',
        hint = 'Marca própria exige um plano pago ativo.';
    end if;
  end if;
  return new;
end;
$function$;
