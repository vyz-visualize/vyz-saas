-- Lote C: adiciona google_business_profile e rd_station_marketing ao enum public.integration_provider.
-- (mercado já existe no enum.)
-- Separado da migration de catálogo (public.platforms) porque o Postgres não permite
-- usar novos valores de enum na mesma transação.

alter type public.integration_provider add value if not exists 'google_business_profile';
alter type public.integration_provider add value if not exists 'rd_station_marketing';

comment on type public.integration_provider is 'Login (OAuth ou credenciais de API) que conecta a plataforma: meta, google, ga4, search_console, google_business_profile, tiktok, linkedin, mercado, rdstation, hubspot, pipedrive, kommo, salesforce, hotmart, kiwify, woocommerce, shopify, nuvemshop, eduzz, activecampaign, mailchimp, klaviyo, rd_station_marketing.';
