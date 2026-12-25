-- Lote B (E-mail Marketing & Automação): registra ActiveCampaign, Mailchimp e Klaviyo
-- em public.platforms para que conexões, ad_accounts e dashboard_sources funcionem
-- imediatamente após aplicar as migrations (além do npm run db:catalog).

insert into public.platforms (id, name, short_name, kind, min_plan_id, oauth_provider, connect_available, sort, is_active)
values
  ('activecampaign', 'ActiveCampaign', 'Active', 'analytics', 'base', 'activecampaign', true, 18, true),
  ('mailchimp', 'Mailchimp', 'Mailchimp', 'analytics', 'base', 'mailchimp', true, 19, true),
  ('klaviyo', 'Klaviyo', 'Klaviyo', 'analytics', 'base', 'klaviyo', true, 20, true)
on conflict (id) do update set
  name = excluded.name,
  short_name = excluded.short_name,
  kind = excluded.kind,
  min_plan_id = excluded.min_plan_id,
  oauth_provider = excluded.oauth_provider,
  connect_available = excluded.connect_available,
  is_active = true,
  updated_at = now();
