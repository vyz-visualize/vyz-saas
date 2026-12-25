-- Lote C: registra Google Meu Negócio (google_business_profile), RD Station Marketing
-- (rd_station_marketing) e ativa Mercado Ads (mercado) em public.platforms para que
-- conexões, ad_accounts e dashboard_sources funcionem imediatamente após aplicar as migrations.

insert into public.platforms (id, name, short_name, kind, min_plan_id, oauth_provider, connect_available, sort, is_active)
values
  ('google_business_profile', 'Google Meu Negócio', 'GMN', 'analytics', 'base', 'google_business_profile', true, 21, true),
  ('rd_station_marketing', 'RD Station Marketing', 'RD Mkt', 'analytics', 'base', 'rd_station_marketing', true, 22, true),
  ('mercado', 'Mercado Ads', 'Mercado', 'ads', 'base', 'mercado', true, 10, true)
on conflict (id) do update set
  name = excluded.name,
  short_name = excluded.short_name,
  kind = excluded.kind,
  min_plan_id = excluded.min_plan_id,
  oauth_provider = excluded.oauth_provider,
  connect_available = excluded.connect_available,
  is_active = true,
  updated_at = now();
