-- Contas conectadas de cada plataforma por workspace (cliente): o Avançado passa de 40 para 20
-- (pedido do Gustavo em 07/12/2026). Quem chega nas 20 recebe na tela o convite para um plano
-- personalizado, pelo WhatsApp. O Personalizado continua com 40; Básico (1) e Padrão (3) não mudam.
--
-- Quem confere o limite é o gatilho de ad_accounts (limit:accounts), que lê
-- plan_entitlements.max_accounts_per_platform ao ligar uma conta. Contas já ligadas acima de 20
-- continuam ligadas: o gatilho só recusa ligar mais uma.
--
-- Os mesmos valores estão no código (ENTITLEMENTS em src/features/pricing/entitlements.ts) e
-- o `npm run db:catalog` grava igual: esta migration só garante o banco sem depender dele.
-- lp_avancado entra porque o catálogo copia o valor do Avançado.

update public.plan_entitlements
set max_accounts_per_platform = 20
where plan_id in ('avancado', 'lp_avancado')
  and max_accounts_per_platform is distinct from 20;

comment on column public.plan_entitlements.max_accounts_per_platform is
  'Contas da mesma plataforma em cada projeto (Básico 1, Padrão 3, Avançado 20, Personalizado 40).';
