-- Frente 3: registra Google Search Console, Hotmart e Kiwify em public.platforms
-- para que conexões, ad_accounts e dashboard_sources funcionem imediatamente após aplicar
-- as migrations (além de continuarem sincronizadas pelo npm run db:catalog).

insert into public.platforms (id, name, short_name, kind, min_plan_id, oauth_provider, connect_available, sort, is_active)
values
  ('search_console', 'Google Search Console', 'GSC', 'analytics', 'base', 'search_console', true, 5, true),
  ('hotmart', 'Hotmart', 'Hotmart', 'crm', 'base', 'hotmart', true, 12, true),
  ('kiwify', 'Kiwify', 'Kiwify', 'crm', 'base', 'kiwify', true, 13, true)
on conflict (id) do update set
  name = excluded.name,
  short_name = excluded.short_name,
  kind = excluded.kind,
  min_plan_id = excluded.min_plan_id,
  oauth_provider = excluded.oauth_provider,
  connect_available = excluded.connect_available,
  is_active = true,
  updated_at = now();
