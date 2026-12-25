-- Lote A (E-commerce & Vendas BR): registra WooCommerce, Shopify, Nuvemshop e Eduzz
-- em public.platforms para que conexões, ad_accounts e dashboard_sources funcionem
-- imediatamente após aplicar as migrations (além do npm run db:catalog).

insert into public.platforms (id, name, short_name, kind, min_plan_id, oauth_provider, connect_available, sort, is_active)
values
  ('woocommerce', 'WooCommerce', 'Woo', 'crm', 'base', 'woocommerce', true, 14, true),
  ('shopify', 'Shopify', 'Shopify', 'crm', 'base', 'shopify', true, 15, true),
  ('nuvemshop', 'Nuvemshop', 'Nuvem', 'crm', 'base', 'nuvemshop', true, 16, true),
  ('eduzz', 'Eduzz', 'Eduzz', 'crm', 'base', 'eduzz', true, 17, true)
on conflict (id) do update set
  name = excluded.name,
  short_name = excluded.short_name,
  kind = excluded.kind,
  min_plan_id = excluded.min_plan_id,
  oauth_provider = excluded.oauth_provider,
  connect_available = excluded.connect_available,
  is_active = true,
  updated_at = now();
