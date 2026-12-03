-- =============================================================================
-- VYZ · Conta grátis com teste de 7 dias
--
-- Quem cria a conta pela tela de login (sem comprar) ganha uma organização com
-- 7 dias de teste: os recursos do Básico, só com o Meta Ads e uma conta de
-- anúncio. O teste é uma assinatura de verdade (provider 'trial', status
-- 'trialing', cancel_at_period_end), então todas as travas que leem a
-- assinatura já valem; no fim do prazo o close_ended_subscriptions (a cada 15
-- min) encerra e o painel fica bloqueado, com os dados guardados.
--
--   billing_provider          + trial
--   workspace_access          + is_trial (o teste está valendo) e trial_ended (o último plano foi o teste, já encerrado)
--   start_free_trial          cria a organização, o dono e o teste (só o servidor chama)
--   enforce_ad_account_rules  no teste: só Meta Ads e 1 conta ligada
--   fulfill_checkout          o teste não barra a compra: a assinatura paga substitui
--   sync_store_subscription   idem para a compra no app (loja)
--
-- O valor novo do enum só é usado em tempo de execução (start_free_trial); o resto
-- compara provider::text, então tudo roda na mesma transação.
-- =============================================================================

alter type public.billing_provider add value if not exists 'trial';

-- ---- acesso: o teste aparece no workspace_access -------------------------------------------

create or replace view public.workspace_access
with (security_invoker = true)
as
select
  w.id as workspace_id,
  s.id as subscription_id,
  s.plan_id,
  s.status as subscription_status,
  s.interval,
  coalesce(s.accounts_quantity, 0)::integer as accounts_quantity,
  s.current_period_end,
  coalesce(s.cancel_at_period_end, false) as cancel_at_period_end,
  coalesce(s.status in ('active', 'trialing', 'past_due'), false) as has_access,
  e.dashboard_templates,
  e.landing_templates,
  e.platforms,
  e.pages_plan_id,
  e.white_label,
  e.audio,
  e.custom_dashboards,
  e.agent_chat,
  e.agent_voice,
  e.max_dashboards,
  e.max_landing_pages,
  (w.hide_vyz_brand and coalesce(e.white_label, false) and coalesce(s.status in ('active', 'trialing', 'past_due'), false)) as hide_vyz_brand_effective,
  coalesce(e.max_members, 1) as max_members,
  s.provider,
  w.product,
  coalesce(s.provider::text = 'trial' and s.status = 'trialing', false) as is_trial,
  coalesce((
    select t.provider::text = 'trial' and t.status in ('canceled', 'incomplete_expired')
    from public.subscriptions t
    where t.workspace_id = w.id
    order by t.created_at desc
    limit 1
  ), false) as trial_ended
from public.workspaces w
left join lateral (
  select sub.*
  from public.subscriptions sub
  where sub.workspace_id = w.id and sub.status not in ('canceled', 'incomplete_expired')
  order by sub.created_at desc
  limit 1
) s on true
left join public.plan_entitlements e on e.plan_id = s.plan_id;
grant select on public.workspace_access to authenticated;

-- ---- começar o teste ----------------------------------------------------------------------------

create or replace function public.start_free_trial(p_user_id uuid, p_company_name text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_ws uuid;
  v_name text := left(btrim(coalesce(p_company_name, '')), 80);
  v_days constant interval := interval '7 days';
begin
  if p_user_id is null or not exists (select 1 from auth.users u where u.id = p_user_id) then
    raise exception using errcode = 'P0001', message = 'auth:required';
  end if;
  if v_name = '' then
    raise exception using errcode = 'P0001', message = 'validation', hint = 'Digite o nome da empresa.';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('vyz:trial:' || p_user_id::text, 0));

  -- dono de uma organização de dashboards assina por ela: o teste é para quem chega
  if exists (
    select 1 from public.workspace_members m
    join public.workspaces w on w.id = m.workspace_id
    where m.user_id = p_user_id and m.role = 'owner' and w.product = 'dash'
  ) then
    raise exception using errcode = 'P0001', message = 'trial:has_workspace',
      hint = 'Você já tem uma organização no VYZ. Entre por ela.';
  end if;
  -- um teste por pessoa
  if exists (
    select 1 from public.subscriptions s
    join public.workspaces w on w.id = s.workspace_id
    where w.created_by = p_user_id and s.provider::text = 'trial'
  ) then
    raise exception using errcode = 'P0001', message = 'trial:used',
      hint = 'O teste grátis já foi usado nesta conta. Assine um plano para continuar.';
  end if;

  insert into public.workspaces (name, slug, created_by, product)
  values (v_name, private.unique_workspace_slug(v_name), p_user_id, 'dash')
  returning id into v_ws;
  insert into public.workspace_members (workspace_id, user_id, role) values (v_ws, p_user_id, 'owner');
  update public.profiles set default_workspace_id = v_ws where id = p_user_id and default_workspace_id is null;

  insert into public.subscriptions (
    workspace_id, plan_id, status, interval, accounts_quantity, provider,
    current_period_start, current_period_end, trial_end, cancel_at_period_end, metadata
  ) values (
    v_ws, 'base', 'trialing', 'month', 1, 'trial',
    now(), now() + v_days, now() + v_days, true, jsonb_build_object('teste_gratis', true)
  );

  -- o Meta Ads já vem sugerido no primeiro acesso
  insert into public.workspace_platforms (workspace_id, platform_id) values (v_ws, 'meta') on conflict do nothing;
  return v_ws;
end;
$$;

revoke all on function public.start_free_trial(uuid, text) from public, anon, authenticated;
grant execute on function public.start_free_trial(uuid, text) to service_role;

-- ---- no teste: só Meta Ads e uma conta ------------------------------------------------------

create or replace function private.enforce_ad_account_rules()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  e public.plan_entitlements%rowtype;
  v_unit text := private.billable_unit(new.platform_id, new.external_id, new.business_external_id);
  v_units integer;
  v_same boolean;
  v_platform_rank smallint;
  v_extra_platforms integer;
  v_above integer;
  v_moved boolean := tg_op = 'UPDATE' and old.is_enabled and new.business_external_id is distinct from old.business_external_id;
  v_reprojected boolean := tg_op = 'UPDATE' and old.is_enabled and new.project_id is distinct from old.project_id;
begin
  if not new.is_enabled or (tg_op = 'UPDATE' and old.is_enabled and not v_moved and not v_reprojected) then
    return new;
  end if;
  -- conta de planilha (metadata.source = 'import') não tem conexão: os dados entram por arquivo ou link
  if new.status <> 'active' or (new.connection_id is null and coalesce(new.metadata ->> 'source', '') <> 'import') then
    raise exception using errcode = 'P0001', message = 'account:not_connected', hint = 'Só contas conectadas e ativas podem ser ligadas.';
  end if;
  if v_moved and not coalesce((select wp.has_access from private.workspace_plan(new.workspace_id) wp), false) then
    new.is_enabled := false;
    new.enabled_at := null;
    return new;
  end if;

  e := private.require_active_plan(new.workspace_id, 'ad_accounts');

  if new.project_id is null then
    new.project_id := private.default_project(new.workspace_id);
  end if;

  -- teste grátis: só Meta Ads, e uma conta ligada na organização inteira
  if exists (
    select 1 from public.subscriptions s
    where s.workspace_id = new.workspace_id and s.provider::text = 'trial' and s.status = 'trialing'
  ) then
    if new.platform_id <> 'meta' then
      raise exception using errcode = 'P0001', message = 'plan:trial_platform',
        hint = 'No teste grátis só o Meta Ads conecta. Assine para liberar as outras plataformas.';
    end if;
    if exists (
      select 1 from public.ad_accounts a
      where a.workspace_id = new.workspace_id and a.is_enabled and a.id <> new.id
    ) then
      if v_moved then
        new.is_enabled := false;
        new.enabled_at := null;
        return new;
      end if;
      raise exception using errcode = 'P0001', message = 'limit:trial_accounts',
        hint = 'No teste grátis vale 1 conta do Meta Ads. Assine para ligar mais contas.';
    end if;
  end if;

  -- plataforma acima do plano: só com plataforma extra contratada (uma por unidade)
  select p.rank into v_platform_rank
  from public.platforms pl join public.plans p on p.id = pl.min_plan_id
  where pl.id = new.platform_id;
  if v_platform_rank > private.plan_rank(e.plan_id) then
    select coalesce(sum(si.quantity), 0) into v_extra_platforms
    from public.subscriptions s
    join public.subscription_items si on si.subscription_id = s.id
    where s.workspace_id = new.workspace_id and s.status in ('active', 'trialing', 'past_due') and si.billing_item_id = 'platform_extra';
    select count(distinct a.platform_id) into v_above
    from public.ad_accounts a
    join public.platforms pl on pl.id = a.platform_id
    join public.plans p on p.id = pl.min_plan_id
    where a.workspace_id = new.workspace_id and a.is_enabled and a.id <> new.id and a.platform_id <> new.platform_id
      and p.rank > private.plan_rank(e.plan_id);
    if v_above + 1 > v_extra_platforms then
      raise exception using errcode = 'P0001', message = 'plan:platform', hint = 'Esta plataforma é de um plano acima do seu. No Básico, contrate a plataforma extra.';
    end if;
  end if;

  -- contas da mesma plataforma neste projeto
  select count(distinct u.unit), coalesce(bool_or(u.unit = v_unit), false)
    into v_units, v_same
  from (
    select private.billable_unit(a.platform_id, a.external_id, a.business_external_id) as unit
    from public.ad_accounts a
    where a.workspace_id = new.workspace_id and a.project_id = new.project_id and a.platform_id = new.platform_id
      and a.is_enabled and a.id <> new.id
  ) u;
  if not v_same then
    v_units := v_units + 1;
  end if;
  if v_units > e.max_accounts_per_platform then
    if v_moved then
      new.is_enabled := false;
      new.enabled_at := null;
      return new;
    end if;
    raise exception using errcode = 'P0001', message = 'limit:accounts',
      hint = format('Seu plano permite %s %s de cada plataforma por projeto.', e.max_accounts_per_platform,
        case when e.max_accounts_per_platform = 1 then 'conta' else 'contas' end);
  end if;
  return new;
end;
$$;

-- ---- a compra substitui o teste ------------------------------------------------------------

create or replace function public.fulfill_checkout(
  p_checkout_id uuid,
  p_provider_customer_id text,
  p_provider_subscription_id text default null,
  p_provider_invoice_id text default null,
  p_payment jsonb default '{}'::jsonb,
  p_period_start timestamptz default now(),
  p_period_end timestamptz default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  c public.checkout_sessions%rowtype;
  v_ws uuid;
  v_sub uuid;
  v_invoice uuid;
  v_end timestamptz;
  v_months integer;
  v_recurring bigint;
  v_once bigint;
  v_plan_lines integer;
  v_bad integer;
begin
  select * into c from public.checkout_sessions where id = p_checkout_id for update;
  if not found then
    raise exception using errcode = 'P0001', message = 'checkout:not_found';
  end if;
  if c.status = 'completed' then
    return c.workspace_id;
  end if;
  if c.status <> 'open' then
    raise exception using errcode = 'P0001', message = 'checkout:not_open';
  end if;
  if c.user_id is null then
    raise exception using errcode = 'P0001', message = 'checkout:no_user';
  end if;

  v_months := case c.interval when 'year' then 12 else 1 end;
  select
    coalesce(sum(i.amount_cents) filter (where i.kind = 'recurring'), 0),
    coalesce(sum(i.amount_cents) filter (where i.kind = 'one_time'), 0),
    count(*) filter (where i.plan_price_id is not null),
    count(*) filter (where
         (i.kind = 'recurring' and c.plan_id is null)
      or (i.plan_price_id is not null and (
            pp.plan_id is distinct from c.plan_id or pp.interval is distinct from c.interval
            or i.quantity <> c.accounts_quantity
            or i.amount_cents <> pp.first_account_cents + pp.extra_account_cents * (i.quantity - 1) + pp.addon_cents))
      or (i.billing_item_id is not null and (bi.kind is distinct from i.kind or i.amount_cents <> bi.unit_cents * i.quantity)))
  into v_recurring, v_once, v_plan_lines, v_bad
  from public.checkout_items i
  left join public.plan_prices pp on pp.id = i.plan_price_id
  left join public.billing_items bi on bi.id = i.billing_item_id
  where i.checkout_session_id = c.id;
  if v_bad > 0
     or v_plan_lines <> (case when c.plan_id is null then 0 else 1 end)
     or (c.plan_id is null and v_once = 0)
     -- no anual, o item do plano guarda o preço por mês arredondado (R$ 41,66) e a cobrança é o
     -- total exato do ano (R$ 499,90): aceita só a diferença desse arredondamento (menos de 1
     -- centavo por mês); no mensal, tem de bater exato
     or abs(c.recurring_cents - v_recurring * v_months) >= v_months
     or c.amount_due_now_cents <> c.recurring_cents + v_once then
    raise exception using errcode = 'P0001', message = 'checkout:invalid_order', hint = 'O pedido não fecha com os itens. Monte o pedido de novo.';
  end if;

  if c.workspace_id is not null then
    if not exists (
      select 1 from public.workspace_members m
      where m.workspace_id = c.workspace_id and m.user_id = c.user_id and m.role = 'owner'
    ) then
      raise exception using errcode = 'P0001', message = 'checkout:not_owner';
    end if;
    v_ws := c.workspace_id;
    -- dois checkouts do mesmo workspace não concluem ao mesmo tempo
    perform pg_advisory_xact_lock(hashtextextended('vyz:checkout:' || v_ws::text, 0));
    if c.plan_id is not null and exists (
      select 1 from public.subscriptions s
      where s.workspace_id = v_ws and s.status in ('active', 'trialing', 'past_due')
        and s.provider::text <> 'trial'
    ) then
      raise exception using errcode = 'P0001', message = 'checkout:already_subscribed',
        hint = 'Este workspace já tem uma assinatura ativa. Troque o plano em Plano.';
    end if;
  else
    insert into public.workspaces (name, slug, business_type_id, created_by)
    values (btrim(c.company_name), private.unique_workspace_slug(c.company_name), c.business_type_id, c.user_id)
    returning id into v_ws;
    insert into public.workspace_members (workspace_id, user_id, role) values (v_ws, c.user_id, 'owner');
    update public.profiles set default_workspace_id = v_ws where id = c.user_id and default_workspace_id is null;
  end if;

  if exists (
    select 1 from public.billing_customers b
    where b.provider = c.provider and b.provider_customer_id = p_provider_customer_id and b.workspace_id <> v_ws
  ) then
    raise exception using errcode = 'P0001', message = 'billing:customer_in_use', hint = 'Este cliente do provedor já é de outro workspace.';
  end if;
  insert into public.billing_customers (workspace_id, provider, provider_customer_id, email, legal_name, tax_id, phone)
  values (v_ws, c.provider, p_provider_customer_id, c.email, btrim(c.company_name), c.tax_id, c.phone)
  on conflict (workspace_id) do update set
    provider = excluded.provider,
    provider_customer_id = excluded.provider_customer_id,
    email = excluded.email,
    legal_name = coalesce(excluded.legal_name, public.billing_customers.legal_name),
    tax_id = coalesce(excluded.tax_id, public.billing_customers.tax_id),
    phone = coalesce(excluded.phone, public.billing_customers.phone);

  if c.plan_id is not null then
    -- assinatura sem acesso (unpaid, paused, incomplete) e o teste grátis são substituídos
    update public.subscriptions
      set status = 'canceled', canceled_at = now(), ended_at = now()
      where workspace_id = v_ws and status not in ('canceled', 'incomplete_expired');

    v_end := coalesce(p_period_end, p_period_start + case c.interval when 'year' then interval '1 year' else interval '1 month' end);
    insert into public.subscriptions (
      workspace_id, plan_id, status, interval, accounts_quantity, provider,
      provider_subscription_id, checkout_session_id, current_period_start, current_period_end
    ) values (
      v_ws, c.plan_id, 'active', c.interval, c.accounts_quantity, c.provider,
      p_provider_subscription_id, c.id, p_period_start, v_end
    )
    returning id into v_sub;

    insert into public.subscription_items (workspace_id, subscription_id, plan_price_id, billing_item_id, quantity, amount_cents)
    select v_ws, v_sub, i.plan_price_id, i.billing_item_id, i.quantity, i.amount_cents
    from public.checkout_items i
    where i.checkout_session_id = c.id and i.kind = 'recurring'
    order by i.position;
  end if;

  insert into public.service_orders (workspace_id, checkout_session_id, billing_item_id, quantity)
  select v_ws, c.id, i.billing_item_id, i.quantity
  from public.checkout_items i
  where i.checkout_session_id = c.id and i.kind = 'one_time'
  order by i.position;

  insert into public.invoices (
    workspace_id, subscription_id, checkout_session_id, provider, provider_invoice_id, status,
    currency, subtotal_cents, total_cents, amount_paid_cents, description, lines,
    period_start, period_end, paid_at
  ) values (
    v_ws, v_sub, c.id, c.provider, p_provider_invoice_id, 'paid',
    c.currency, c.amount_due_now_cents, c.amount_due_now_cents, c.amount_due_now_cents,
    case when c.plan_id is null then 'Pedido avulso' else 'Assinatura ' || c.plan_id end,
    coalesce((
      select jsonb_agg(jsonb_build_object(
        'label', i.label, 'kind', i.kind, 'quantity', i.quantity,
        'plan_price_id', i.plan_price_id, 'billing_item_id', i.billing_item_id,
        'months', case when i.kind = 'recurring' then v_months else 1 end,
        'monthly_amount_cents', case when i.kind = 'recurring' then i.amount_cents end,
        -- a linha do plano no anual leva o total exato do ano (o que sobra do recorrente sem os extras)
        'amount_cents', case
          when i.plan_price_id is not null and v_months > 1 then c.recurring_cents - (v_recurring - i.amount_cents) * v_months
          when i.kind = 'recurring' then i.amount_cents * v_months
          else i.amount_cents
        end
      ) order by i.position)
      from public.checkout_items i where i.checkout_session_id = c.id
    ), '[]'::jsonb),
    case when c.plan_id is not null then p_period_start end,
    case when c.plan_id is not null then v_end end,
    now()
  )
  returning id into v_invoice;

  insert into public.payment_transactions (
    workspace_id, invoice_id, checkout_session_id, provider, provider_payment_id, kind, status,
    amount_cents, currency, method, card_brand, card_last4, installments, processed_at
  ) values (
    v_ws, v_invoice, c.id, c.provider, nullif(p_payment ->> 'provider_payment_id', ''), 'charge', 'succeeded',
    c.amount_due_now_cents, c.currency,
    nullif(p_payment ->> 'method', ''), nullif(p_payment ->> 'card_brand', ''), nullif(p_payment ->> 'card_last4', ''),
    nullif(p_payment ->> 'installments', '')::smallint, now()
  );

  -- plataformas contratadas viram as sugeridas no onboarding (só com plano)
  if c.plan_id is not null then
    insert into public.workspace_platforms (workspace_id, platform_id)
    select v_ws, p.id
    from public.platforms p
    where (p.id = 'meta' and coalesce((c.selection ->> 'meta')::integer, 0) > 0)
       or (p.id = 'google' and coalesce((c.selection ->> 'google')::integer, 0) > 0)
       or (p.id = 'ga4' and coalesce((c.selection ->> 'ga4')::integer, 0) > 0)
    on conflict do nothing;
  end if;

  update public.checkout_sessions
    set status = 'completed', completed_at = now(), workspace_id = v_ws
    where id = c.id;

  return v_ws;
end;
$$;

create or replace function public.sync_store_subscription(
  p_user_id uuid,
  p_store text,
  p_plan_id text,
  p_interval public.billing_interval,
  p_accounts integer,
  p_status public.subscription_status,
  p_period_start timestamptz,
  p_period_end timestamptz,
  p_cancel_at_period_end boolean
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_key text := 'rc:' || p_user_id::text;
  v_ws uuid;
  v_sub uuid;
  v_ended boolean := p_status in ('canceled', 'incomplete_expired');
  v_was_ended boolean;
begin
  if p_store not in ('app_store', 'play_store') then
    raise exception using errcode = 'P0001', message = 'store:invalid';
  end if;

  select id, status in ('canceled', 'incomplete_expired') into v_sub, v_was_ended
  from public.subscriptions where provider_subscription_id = v_key for update;
  -- assinatura encerrada e nova compra na loja: a antiga fica no histórico
  -- (chave arquivada) e a nova nasce no workspace escolhido agora
  if found and v_was_ended and not v_ended then
    update public.subscriptions set provider_subscription_id = v_key || ':' || v_sub::text where id = v_sub;
  elsif found then
    update public.subscriptions set
      plan_id = p_plan_id,
      interval = p_interval,
      accounts_quantity = p_accounts,
      status = p_status,
      provider = p_store::public.billing_provider,
      current_period_start = p_period_start,
      current_period_end = p_period_end,
      cancel_at_period_end = p_cancel_at_period_end,
      canceled_at = case when v_ended then coalesce(canceled_at, now()) else null end,
      ended_at = case when v_ended then coalesce(ended_at, now()) else null end
    where id = v_sub
      and (plan_id, interval, accounts_quantity, status, current_period_start, current_period_end, cancel_at_period_end)
        is distinct from (p_plan_id, p_interval, p_accounts::smallint, p_status, p_period_start, p_period_end, p_cancel_at_period_end);
    return v_sub;
  end if;

  if v_ended then
    return null;
  end if;

  select c.workspace_id into v_ws
  from public.store_customers c
  join public.workspace_members m on m.workspace_id = c.workspace_id and m.user_id = c.user_id and m.role = 'owner'
  where c.user_id = p_user_id;
  if v_ws is null then
    raise exception using errcode = 'P0001', message = 'store:no_workspace';
  end if;
  -- o teste grátis dá lugar à assinatura comprada na loja
  update public.subscriptions
     set status = 'canceled', canceled_at = now(), ended_at = now()
   where workspace_id = v_ws and provider::text = 'trial' and status not in ('canceled', 'incomplete_expired');
  if exists (select 1 from public.subscriptions s where s.workspace_id = v_ws and s.status not in ('canceled', 'incomplete_expired')) then
    raise exception using errcode = 'P0001', message = 'store:workspace_has_plan';
  end if;

  insert into public.subscriptions (
    workspace_id, plan_id, status, interval, accounts_quantity, provider, provider_subscription_id,
    current_period_start, current_period_end, cancel_at_period_end
  ) values (
    v_ws, p_plan_id, p_status, p_interval, p_accounts, p_store::public.billing_provider, v_key,
    p_period_start, p_period_end, p_cancel_at_period_end
  )
  returning id into v_sub;
  return v_sub;
end;
$$;
