-- Frente 3: adiciona Google Search Console, Hotmart e Kiwify ao enum integration_provider.
-- A inserção em public.platforms fica na migration seguinte (Postgres não permite usar
-- valores recém-adicionados de um enum na mesma transação do ALTER TYPE ADD VALUE).

alter type public.integration_provider add value if not exists 'search_console';
alter type public.integration_provider add value if not exists 'hotmart';
alter type public.integration_provider add value if not exists 'kiwify';

comment on type public.integration_provider is 'Login (OAuth ou credenciais de API) que conecta a plataforma: meta, google, ga4, search_console, tiktok, linkedin, mercado, rdstation, hubspot, pipedrive, kommo, salesforce, hotmart, kiwify.';
