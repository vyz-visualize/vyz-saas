-- Salesforce como CRM: só acrescenta o valor ao enum dos logins. Por enquanto a conexão é
-- por token (o cliente cola o token de acesso e o endereço da organização); a plataforma
-- e o oauth_provider dela entram pelo npm run db:catalog.

alter type public.integration_provider add value if not exists 'salesforce';

comment on type public.integration_provider is 'Login (OAuth) que conecta a plataforma: meta, google, ga4, tiktok, linkedin, mercado, rdstation, hubspot, pipedrive, kommo, salesforce.';
