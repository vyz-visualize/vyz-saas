-- Contas conectadas de cada plataforma por workspace (cliente): o Avançado passa de 3 para 40.
-- O Personalizado passa de 10 para 40, para não ficar abaixo do Avançado.
-- Básico (1) e Padrão (3) não mudam. Workspaces, dashboards, usuários e preços também não.
--
-- Quem confere o limite é o gatilho de ad_accounts (limit:accounts), que lê
-- plan_entitlements.max_accounts_per_platform. A coluna aceita de 1 a 50 (check da migration
-- 20261105010000_projects): 40 cabe, sem mexer no check.
--
-- Os mesmos valores estão no código (ENTITLEMENTS em src/features/pricing/entitlements.ts) e
-- o `npm run db:catalog` grava igual: esta migration só garante o banco sem depender dele.
-- lp_avancado entra porque o catálogo copia o valor do Avançado (landing pages não conectam
-- contas: o número ali é só espelho).

update public.plan_entitlements
set max_accounts_per_platform = 40
where plan_id in ('avancado', 'personalizado', 'lp_avancado')
  and max_accounts_per_platform is distinct from 40;

comment on column public.plan_entitlements.max_accounts_per_platform is
  'Contas da mesma plataforma em cada projeto (Básico 1, Padrão 3, Avançado e Personalizado 40).';
