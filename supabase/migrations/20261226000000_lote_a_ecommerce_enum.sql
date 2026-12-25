-- Lote A (E-commerce & Vendas BR): adiciona WooCommerce, Shopify, Nuvemshop e Eduzz
-- ao enum integration_provider. A inserção em public.platforms fica na migration seguinte
-- porque o Postgres não permite usar novos valores de enum na mesma transação.

alter type public.integration_provider add value if not exists 'woocommerce';
alter type public.integration_provider add value if not exists 'shopify';
alter type public.integration_provider add value if not exists 'nuvemshop';
alter type public.integration_provider add value if not exists 'eduzz';

comment on type public.integration_provider is 'Login (OAuth ou credenciais de API) que conecta a plataforma: meta, google, ga4, search_console, tiktok, linkedin, mercado, rdstation, hubspot, pipedrive, kommo, salesforce, hotmart, kiwify, woocommerce, shopify, nuvemshop, eduzz.';
