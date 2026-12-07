# VYZ · Arquitetura

Como o projeto está organizado: produtos, rotas, pastas, banco, segurança e os caminhos do usuário. Os outros documentos estão listados em `docs/README.md`.

## 1. Visão geral

```
                      vyzualize.com.br (Next.js na Vercel)
   ┌──────────────┬───────────────┬──────────────┬───────────────┬──────────────┐
   │ site e planos│   checkout    │    painel    │ páginas       │ API do app   │
   │ (marketing)  │  (checkout)   │   (painel)   │ públicas      │ /api/v1      │
   └──────┬───────┴───────┬───────┴──────┬───────┴───────┬───────┴──────┬───────┘
          │               │              │               │              │
          └───────────────┴──── Supabase (Postgres + Auth + Storage + Vault) ┘
                                         │
        cobrança (Stripe) · OAuth das plataformas · RevenueCat (lojas) · Claude
                                         │
                        apps/mobile (Expo, iOS e Android) usa a mesma API
```

- **Stack:** Next.js 16 (App Router, Cache Components, `proxy.ts`), React 19, Tailwind v4, Supabase (Postgres, Auth, Storage, Vault, pg_cron), zod 4, vitest (com PGlite nos testes do banco), Stripe, Redis da Upstash (opcional, cache curto) e a API do Claude ("Pedir ao Vyz"). App: Expo SDK 58, pastas nativas geradas pelo `expo prebuild` e builds locais (sem EAS).
- **Um repositório:** site, painel, API, banco (`supabase/migrations`), app (`apps/mobile`) e tipos compartilhados (`packages/shared`).

## 2. Dois produtos

O VYZ tem dois produtos separados, cada um com 3 planos (Básico, Padrão, Avançado). Hoje o site vende só dashboards: as landing pages estão desligadas (`SHOW_LANDING_PAGES = false` em `lib/flags.ts`).

| | Dashboards | Landing pages |
|---|---|---|
| Plano no banco | `base`, `pro`, `avancado` (+ `personalizado`) | `lp_base`, `lp_pro`, `lp_avancado` |
| Preço | mensal ou anual (o anual é o total exato do ano, `PLAN_YEAR`, ~17% a menos); ver a tabela abaixo. Personalizado: sob consulta | por página: R$ 950 de criação + R$ 99/mês de hospedagem cada (1, 3 ou 5 páginas) |
| Depois do pagamento | onboarding (`/comecar`) e o primeiro dashboard | popup de boas-vindas com a galeria de templates |
| Endereço | `dash.vyzualize.com.br/<cliente>` | `lps.vyzualize.com.br/<cliente>` |
| Menu do painel | Início, o workspace aberto (Visão geral, Dashboards, Contas, Pessoas, Acessos, Ajustes) e Rotina (A Fazer, Compartilhar) | Landing pages, Leads, Plano, Configurações |

**Planos de dashboards** (fonte: `features/pricing/pricing.ts` e `entitlements.ts`; o banco recebe pelo `npm run db:catalog`):

| Plano | Mensal | Anual | Workspaces (clientes) | Contas de cada plataforma por workspace | Dashboards | Usuários |
|---|---|---|---|---|---|---|
| Básico | R$ 49,90 | R$ 499,90 | até 3 | 1 | 3 | 1 |
| Padrão | R$ 149,90 | R$ 1.499,90 | até 5 | até 3 | 10 | ilimitados |
| Avançado | R$ 299,90 | R$ 2.999,90 | ilimitados | até 40 | 40 | ilimitados |
| Personalizado | sob consulta | sob consulta | ilimitados | até 40 | 100 | ilimitados |

- Contas conectadas: o limite é por plataforma, dentro de cada workspace (`maxAccountsPerPlatform`); no Meta Ads, as contas de anúncio da mesma Business Manager contam como uma. O banco confere (`plan_entitlements.max_accounts_per_platform`).
- **Clareza nas telas de planos:** as quatro quantidades vêm primeiro, na mesma ordem e com as mesmas palavras nos três planos (`planQuantities` em `entitlements.ts`): workspaces (clientes), contas de cada plataforma por cliente, dashboards e usuários. Valem para os cartões do site (`marketing/sections/Planos.tsx`), para a tabela de limites do painel (`LIMIT_ROWS`, página Plano) e para o paywall do app (`STORE_PLAN_HIGHLIGHTS`; um teste confere que os textos são os mesmos).
- **Dicas:** cada item dos cartões e cada linha da tabela de limites tem uma explicação em linguagem simples. Os textos ficam só em `features/pricing/plan-tips.ts` (`PLAN_TIPS`) e quem mostra é o `HelpTip` (`components/ui/Tooltip.tsx`): abre com o mouse, com o foco do teclado e com o toque. Mudou um limite ou um recurso? Confira a dica.
- Todas as plataformas em todos os planos (sem restrição); as que funcionam hoje estão em `AVAILABLE_PLATFORMS` (`docs/PLATAFORMAS.md`).
- Logo e cor do workspace em todos os planos; sem a marca VYZ (`whiteLabel`) só no Personalizado.
- **Logo por dashboard** (todos os planos): cada dashboard pode ter a logo do cliente dele (`dashboards.brand_logo_path`), posta no editor, em "Marca e ajustes" (`server/dashboards/logo-actions.ts`, regras em `features/dashboards/logo.ts`). A logo que aparece é a do dashboard; sem ela, a do workspace; sem ela, a da organização (`pickDashboardLogo`). Vale no painel, no link, no PDF e no app. Duplicar o dashboard copia o arquivo; excluir apaga.
- **Rodapé do dashboard:** "Dashboard desenvolvido pela Vyzualize" (`DASHBOARD_CREDIT`) no pé de todo dashboard (painel, link e capa do PDF). Some só com a marca VYZ oculta (Personalizado). Na aba encaixada na tela, a grade termina antes para o rodapé caber sem rolagem (`FOOTER_RESERVE` em `DashboardBody.tsx`).
- O anual é o total do ano (`PLAN_YEAR`); o banco guarda o por mês arredondado e aceita a diferença (`docs/BANCO.md`, "Preço anual").
- Os planos são os mesmos no app, vendidos pela loja (`docs/MOBILE.md`).

**O caminho do usuário fica salvo no banco** (`product_line`: `dash` | `lp`):

- `plans.product` é a fonte.
- `checkout_sessions.product` guarda o que a pessoa escolheu na página de preços. Uma trigger confere com o plano.
- `subscriptions.product` é copiado do plano. A troca de plano só acontece dentro do mesmo produto (`plan:product_mismatch`).
- `workspaces.product` diz o lado da plataforma. Cada produto tem a sua organização (tabela `workspaces`): comprar LP não mexe na de dashboards.
- `profiles.product` é o último produto em que o usuário entrou.
- `product_events` é o histórico (só cresce) de quem entrou em qual produto, por checkout, loja ou troca.

No código: `Product` e as funções de plano em `features/pricing/pricing.ts` (`planDbId`, `parsePlanDbId`, `PRODUCT_HOME`), e `session.workspace.product` em toda tela do painel.

## 3. Rotas (`src/app`)

Grupos de rota isolados: cada um tem o próprio layout, e nenhum importa o motion, o layout ou o estado de outro (regra de ESLint `no-restricted-imports`).

```
(marketing)/page.tsx                    site: hero, como funciona, Inteligência, planos (LP oculta: SHOW_LANDING_PAGES em lib/flags.ts)
(checkout)/assinar                      1. dados (Google ou e-mail) → pagamento/[id] → concluido/[id]
(auth)/entrar, recuperar-senha,         login (e-mail e senha ou Google), senha, convite de equipe
       redefinir-senha, convite/[token]
(onboarding)/comecar                    negócio → plataformas → conectar contas → primeiro dashboard (só dashboards)
(painel)/painel/...                     o SaaS (menu por produto)
  page.tsx                              Início (dashboards) · LP vai para /painel/landing-pages
  workspaces, workspaces/[id]           lista de workspaces e cada um: Visão geral e as abas dashboards,
                                        contas, pessoas, acessos, ajustes
  dashboards, dashboards/novo, [id], [id]/editar
  a-fazer, compartilhar                 Rotina
  contas                                Conexões (logins da organização e todas as contas)
  plano, configuracoes, whatsapp        organização, cobrança e relatórios pelo WhatsApp
  landing-pages, novo, [id] (editor), leads   com SHOW_LANDING_PAGES desligada: "em breve" + lista de espera
  interno                               painel interno, só para os admins da Vyzualize
  projetos                              endereço antigo, redireciona para workspaces
  w/[slug]/route.ts                     entrada do cliente: abre o workspace e leva ao produto dele
(publico)/p/[slug]                      landing page publicada
(publico)/r/[token]                     dashboard compartilhado (só leitura; conta a visita para a aba Acessos)
(legal)/termos, privacidade, exclusao-de-dados
(mock)/integracoes/simulacao/[provider] consentimento simulado das plataformas (sem credenciais reais)
dev/...                                 bancadas, só no next dev (painel, templates, dados, primeiro-acesso, configuracoes)
auth/callback, auth/confirm             volta do OAuth e dos links de e-mail (Supabase, PKCE)
api/v1/...                              API do app nativo (Bearer do Supabase, mesmo RLS)
api/billing/webhook, stripe/retorno     cobrança pela Stripe (webhook e volta do Checkout)
api/webhooks/revenuecat, whatsapp       compras nas lojas; status e respostas do WhatsApp
api/integrations/[provider]/start|callback   OAuth das plataformas
api/links/visita                        sinais de visita do link compartilhado (aba Acessos)
api/dashboards/[id]/atualizar           atualiza as contas atrasadas ao abrir um dashboard
api/landing-pages/leads                 formulário das LPs publicadas
api/sessao                              nome de quem está logado, para o site estático
api/cron/sync, digest, whatsapp, resumo-admin   agendamentos (vercel.json; rejectCron em server/sync/cron.ts exige o Bearer CRON_SECRET)
                                                 sync: ?grupo=anuncios (Meta, Google, GA4, CRMs; 09, 15, 21 UTC) e ?grupo=organico
                                                 (Instagram e Página; 07, 12, 19 UTC). Regras da rodada em features/sync/round.ts:
                                                 só começa conta que cabe no tempo, encerra a que passa do limite, fecha as
                                                 abertas há 15 min e avisa as contas há mais de 24 h sem sincronizar.
```

`src/proxy.ts` (o antigo middleware): renova a sessão, manda quem não está logado para `/entrar`, devolve 404 de verdade para `/p` e `/r` inexistentes e, nos subdomínios `dash.`/`lps.`, reescreve `/<cliente>` para `/painel/w/<cliente>`.

### Interface do painel

O painel (área logada) tem tokens próprios, a mesma paleta do app nativo. O site, o checkout, o login e as páginas públicas seguem nos tokens da marca.

- **Tokens** (`src/app/globals.css`): a moldura marca `[data-ui="app"]` e os tokens sobem para a raiz (`:root:has([data-ui="app"])`), para valer também nos menus e selects que o Radix desenha no `<body>`. Fundo neutro, cartão branco, linha fina, oliva só como destaque, raios 10 e 16 (`--r-control`, `--r-card`), elevação leve (`--elev-card`, `--elev-pop`) e `--surface-2` para preenchimentos discretos. Claro e escuro.
- **Dashboard do cliente**: fica nos tokens da marca dentro do painel (classe `.tokens-brand` no `<main>` da tela cheia e nas miniaturas), igual ao que o cliente vê no link e no PDF.
- **Prévia na lista de dashboards** (`src/features/dashboards/preview/`): o cartão mostra a miniatura da primeira aba e, com o mouse parado em cima, um popup maior, sem precisar abrir. Dashboard com conta ativa só aparece com os números reais dele (`loadDashboardPreviews`, em `src/server/dashboards/preview.ts`: lotes de até 4, só os cartões visíveis, mesma permissão e mesmo cache da página, sem contar como visita); enquanto carrega, sem dado ou em falha fica a faixa neutra. Sem conta, a amostra do modelo com o selo "Amostra". O popup abre ao lado do cartão; sem espaço ao lado, embaixo, em cima ou por cima da lista. Só não abre com toque, com o foco do teclado e em tela de celular.
- **Moldura** (`features/workspace/AppShell.tsx`) e **menu integrado** (`Sidebar.tsx`): a moldura tem o oliva da marca (`--frame*`) e o conteúdo fica num painel arredondado encaixado nela, sem barra no topo e com largura fluida (sem coluna máxima). O item ativo é uma aba na cor do painel que se funde nele pelos cantos côncavos (`.side-tab`). O menu tem só o dia a dia: Início, o workspace aberto e a Rotina (A Fazer, Compartilhar). No topo dele, o seletor de workspaces (lista com busca a partir de 7, "Todos os workspaces", "Novo workspace" e a organização: plano, Conexões, configurações e troca de organização; nessas páginas ele fica aceso); na troca, a pessoa continua na mesma aba. No rodapé, o uso do plano e o menu da pessoa (Minha conta, Plano e cobrança, Sair). Recolhe para um trilho de 76 px pelo botão do rodapé ou com `[` (`vyz:sidebar`, em `<html data-sidebar>`, aplicado antes da primeira pintura). A navegação mora em `nav.ts` (fonte única do menu, da barra do celular e da folha "Mais"). No celular: topo com o workspace aberto, barra flutuante embaixo e a folha "Mais" (workspaces, o resto do menu nos mesmos grupos e as páginas da organização).
- **Identidade do workspace** (`features/projects/identity.ts`, `WorkspaceAvatar.tsx`, ações em `server/projects/identity.ts`): cada workspace pode ter cor e logo (aba Ajustes; member com acesso a ele). O avatar mostra a logo ou as iniciais na cor, no seletor do menu, nas listas, no cabeçalho, no topo do celular e na folha "Mais". Nos dashboards do workspace, a logo dele entra no lugar da logo da organização: na tela do painel e no editor (prévia) sempre; no link do cliente (e no PDF), com a mesma regra da marca própria do plano.
- **Tour do painel** (`PanelTour` em `features/onboarding/DashboardTour.tsx`, passos em `PANEL_TOUR_STEPS`): no primeiro acesso, onde fica cada coisa (workspaces, o workspace aberto, a Rotina, plano e conta, Pergunte ao VYZ; no celular, o topo, a barra e o "Mais"). Os alvos são `data-tour="..."`; o que não está na tela fica de fora. Uma vez por pessoa (`user_guides`, guia `panel_tour`), só no Dash e com plano ativo; o tour do primeiro dashboard é outro guia (`dashboard_tour`). Na bancada, `?tour=1`.
- **Workspace aberto**: o do endereço (`/painel/workspaces/<id>/...`) ou, fora dele, o último aberto (cookie `vyz-project`, gravado no navegador por `rememberProject`). O menu mostra o grupo dele (Visão geral, Dashboards, Contas, Pessoas, Acessos, Ajustes); `/painel/dashboards` redireciona para os dashboards dele; o dashboard novo sem conta nasce nele.
- **Área do workspace** (`/painel/workspaces/[id]` e as abas `dashboards`, `contas`, `pessoas`, `acessos`, `ajustes`; `features/projects/workspace/`, dados em `server/projects/detail.ts`): Visão geral (primeiros passos, números, destaques da semana, contas por plataforma, equipe), Dashboards (CRUD), Contas (ligar, desligar, sincronizar, mover, remover e trazer contas dos logins; `server/projects/accounts.ts`), Pessoas (quem acessa, quem está fora, convites e vagas), Acessos (seção "Acessos do cliente", abaixo) e Ajustes (nome, cor, logo e arquivar). No computador, o menu lateral é a navegação do workspace e a aba tem o próprio título (`PageHeader`); no celular, abas logo abaixo do caminho. `/painel/contas` é **Conexões**: os logins da organização e todas as contas.
- **Kit** (`components/ui/kit.tsx`, `styles.ts`): `PageHeader`, `SectionHeader`, `Tabs` (trilho), `Badge`, `StatTile`, `EmptyState`, `Modal` (vira folha que sobe no celular) e `ModalActions`; botões `btn.small` (principal), `btn.subtle`, `btn.quiet`, `btn.danger` e `btn.icon`. Cartão: `rounded-card border border-line bg-card` (a elevação entra sozinha no painel) ou o utilitário `surface`.
- **Padrões de tela**: uma ação principal por tela; ações secundárias no menu de três pontos; listas longas viram cartões abaixo de `lg` (nada rola de lado no celular); páginas longas em abas (Plano, Configurações).
- **Nomes**: na interface, o cliente ou marca (tabela `projects`) se chama **workspace** e a conta de cima (tabela `workspaces`: plano, cobrança, equipe) se chama **organização**. Tabelas, colunas e rotas de API continuam com os nomes antigos.
- **Equipe por workspace** (`project_members`, migration `20261118090000`): dono e admin da organização veem todos os workspaces; editor e leitor só os seus (regras restritivas no banco em contas, dashboards e filhas, tarefas, otimizações e métricas). Quem lê com a chave de serviço para mandar algo a uma pessoa (WhatsApp, push, Desfazer) filtra com `userProjectIds`.
- **Bancada** (`/dev/painel?tela=inicio`, só no `next dev`): a moldura com cada tela e dados de exemplo, sem banco nem conta de teste. Telas em `src/app/dev/painel/` (`harness.tsx`, `screens-*.tsx`; as do workspace em `screens-workspace.tsx`: `workspace`, `workspace-novo`, `workspace-dashboards`, `workspace-contas`, `workspace-contas-vazio`, `workspace-pessoas`, `workspace-acessos` (e `-parado`, `-nunca`, `-vazio`), `workspace-ajustes`); `?plano=base|pro|avancado` e `?papel=viewer|member|admin` trocam o plano e o papel; `?tour=1` mostra o tour do painel (sem gravar).

## 4. Pastas

```
src/
  app/                rotas (acima)
  proxy.ts
  components/
    brand/            Wordmark, geometria do logo
    ui/               botões, Modal, campos, abas, selos, Segmented, Toast, Paywall (recurso borrado + "Liberar no …"), kit
    charts/, bklit/   gráficos em SVG feitos à mão e a biblioteca de gráficos importada
    motion/           só para o site (Lenis, reveals, intro)
  features/           domínio + UI, código que roda no navegador ou é puro
    pricing/          preços (pricing.ts), itens de cobrança (catalog.ts), limites por plano (entitlements.ts)
    templates/        catálogos de dashboard e de LP, um arquivo por visual ou template (docs/TEMPLATES.md)
    metrics/          definições de métrica e regras de cálculo
    analytics/        dashboards com dados reais, agregação, filtros, criativos e formatos
    dashboards/       widgets, galeria, editor, Pedir ao Vyz (ask/), personalizar métricas
    accounts/         plataformas, modos de conexão e contas
    projects/         workspaces (clientes): identidade, equipe, acessos do cliente
    workspace/        moldura do painel (AppShell, Sidebar, nav.ts), Início, Plano, Configurações, Upsell
    todo/, insights/, optimize/   A Fazer, análises automáticas e sugestões de otimização
    import/           leitura de planilhas (mídia e lançamento)
    whatsapp/         relatórios pelo WhatsApp (docs/WHATSAPP.md)
    agent/            assistente VYZ (só no painel): motor, drawer, mascote, voz
    landing-pages/    galeria, editor, renderizador, leads
    checkout/         pedido (order.ts), formulário, pagamento, troca de plano, linhas da Stripe
    onboarding/       passos do /comecar e tours
    marketing/        seções do site, estado do plano escolhido
    admin/            painel interno da Vyzualize
    auth/, share/, integrations/, sync/, catalog/, legal/
  server/             só servidor ("server-only"): ações, consultas, integrações
    actions/          runAndRefresh: o miolo comum das Server Actions que mudam dados
    auth/             sessão, workspace atual (requireWorkspace para páginas, authorize para ações, currentWorkspaceSession para leituras), Google, Bearer do app (apiJson, apiError)
    billing/          checkout, provedor (mock/Stripe), assinatura, loja (RevenueCat)
    integrations/     OAuth das plataformas (providers/), tokens no Vault
    sync/, analytics/ sincronização das contas (sync/live/) e leitura do armazém de métricas
    import/           planilhas: importação, Google Sheets e releitura agendada
    projects/         workspaces: detalhe, contas, identidade, acessos do cliente
    dashboards/, landing-pages/, onboarding/, workspace/, share/, guides/
    todo/, insights/, optimize/, whatsapp/, push/
    agent/, ai/       contexto do assistente e cliente do Claude
    admin/            exclusão de conta (script interno) e painel interno
    mmm/, cache/      carga do histórico do MMM e Redis (docs/MMM.md)
    history/          logs de auditoria e atividade
    security/, http/  rate limit e dados da requisição
    supabase/         clientes (usuário e admin) e tradução de erros do banco
    env.ts            variáveis validadas (zod)
  lib/                utilitários sem domínio: flags, format (moeda, plural, meses), text (fold), guards (isRecord), random, whatsapp, ids, hooks, navigation, product-hosts, site, store (localStorage), supabase/cookies
packages/shared/      tipos e regras usados pelo site e pelo app (API, créditos, planos da loja)
apps/mobile/          app Expo (docs/MOBILE.md)
supabase/migrations/  o banco, em ordem (docs/BANCO.md)
scripts/
  db/                 gen-types (tipos do banco), sync-catalog (planos, preços, templates)
  dev/                conta de teste (--product dash|lp), cookie de sessão, sincronizar uma conta
  admin/              exclusão de dados de uma conta (docs/EXCLUSAO-DE-DADOS.md)
  mmm/                fila da carga do histórico do MMM
  build/              checagem de marcadores pendentes (postbuild)
  check/              consultas da Google Ads API
  store/              lista dos produtos das lojas
docs/                 esta pasta (índice em docs/README.md)
```

**Regras de organização**
1. **Uma fonte por assunto.** Preço e limite: `features/pricing`. Templates: `features/templates`. Métrica: `features/metrics`. O banco recebe uma cópia pelo `npm run db:catalog`; o código é a verdade.
2. **`features` não acessa o banco.** Leitura e escrita ficam em `server/` (Server Actions, consultas e Route Handlers). As páginas chamam `server/` e passam os dados prontos.
3. **O banco repete as regras.** Limites, papéis e produto são conferidos no servidor **e** no Postgres (RLS e triggers). A tela é só a primeira barreira.
4. **Um arquivo por template** (docs/TEMPLATES.md).
5. **Mock atrás de interface.** Cobrança (`server/billing/provider.ts`) e OAuth (`server/integrations/providers`) têm a versão simulada e a real com a mesma interface; a variável de ambiente escolhe.

## 5. Fluxo do cliente

```
Site (/#planos)
  toggle Dashboards | Landing pages  →  "Assinar o Padrão"
        │  /assinar?produto=lp&plano=pro&periodo=mensal
        ▼
Checkout
  sem conta: Criar conta com Google (volta ao pedido logado) ou com e-mail e senha
  com conta: só empresa e aceite
  → checkout_sessions + checkout_items (o servidor recalcula o preço; o navegador nunca manda valor)
        ▼
Pagamento (Checkout hospedado da Stripe; simulado no dev e para CHECKOUT_SIMULATED_EMAILS)
  → fulfill_checkout (banco, numa transação): workspace, assinatura, itens, fatura, transação
  → triggers: produto no workspace e no perfil, product_events, onboarding pulado em LP
        ▼
Concluído → entrada do produto (dash.…/<cliente> ou lps.…/<cliente>, ou /painel/w/<cliente>)
  dashboards: /comecar (onboarding) → primeiro dashboard
  landing pages: /painel/landing-pages?bemvindo=1 → popup "escolha o template" → editor
```

Dentro do painel, os recursos de planos acima aparecem borrados com "Liberar no <plano>" (`components/ui/Paywall.tsx`, `features/workspace/Upsell.tsx`), e a troca leva à tela Plano já com o plano escolhido (`/painel/plano?liberar=pro`). O outro produto aparece como oferta no fim do Início.

## 6. Banco (resumo)

Detalhes em `docs/BANCO.md`, com a lista de todas as migrations (`supabase/migrations/`). Em resumo: catálogo e identidade, cobrança, integrações e armazém de métricas (anúncio, orgânico, GA4 e CRM), dashboards e links, LPs, limites do plano por gatilho, histórico particionado, app nativo, workspaces com equipe própria, A Fazer, otimizações, WhatsApp, MMM e acessos do cliente.

Segurança: RLS em todas as tabelas (negado por padrão), funções `security definer` com `search_path` vazio no schema `private`, erros no formato `grupo:motivo` traduzidos em `server/supabase/errors.ts`.

### Métricas de cada dashboard

`features/dashboards/metric-prefs.ts` tem o catálogo por plataforma (grupo, explicação, se o investimento dá para recalcular a partir dela) e as regras: padrão, mínimo de 1 por seção, máximo de 10 cards. O banco guarda só a diferença para o padrão, em `dashboards.metric_prefs`, por plataforma. Vale no painel, no link e no PDF.

Nos dashboards de exemplo cada aba tem os próprios cards: `pageKpiIds` é a fonte única da tela, do PDF, do link e do contador do painel, que conta a aba aberta. Oculto some de todas as abas; adicionado aparece em todas as que têm fileira de cards; aba sem fileira continua sem. Nos dashboards com dados reais, a fileira só existe na Visão geral. Quem pode editar também oculta pelo card (grava na hora, com Desfazer; `MetricActions.tsx`). O contador do painel recebe a lista que a tela está desenhando, inclusive com escolhas não salvas. Topo do dashboard: botões e abas que não cabem vão para menus (`components/ui/fit-items.ts`), sem quebra de linha nem rolagem.

### Modo personalizar

"Editar dashboard" liga a edição no próprio dashboard (`features/dashboards/MetricEditor.tsx`). O painel fica na lateral direita no computador (o dashboard estreita ao lado, `EDITING_PAD`) e vira uma folha que sobe de baixo no tablet e no celular. Ele tem uma regra visual só:

- **Resumo da aba, na ordem da tela:** Cards (com o ✕ de cada um e o limite de 10), Gráficos e tabelas (cada bloco com uma ação só: Ocultar, se é do modelo; Remover, se foi somado; Mostrar, nos ocultos) e Colunas das tabelas.
- **"+ Adicionar" no fim de cada seção:** abre a lista dela, com Voltar no topo. São três listas: card, gráfico (Pedir ao Vyz, blocos ocultos do modelo e cards por plataforma, cada um com o limite) e colunas.
- **Quantas telas a aba vira:** o dashboard não rola, então o painel diz quantas telas a aba ocupa. A grade abre um respiro com uma linha tracejada onde cada tela começa (`screenBreaks` em `layout/model.ts`).
- **Apontar um bloco** no painel acende o mesmo bloco na grade, e vice-versa (`highlight` em `metric-edit-context.tsx`).

Na grade (`layout/GridCanvas.tsx`, que vale para as abas padrão e para todos os visuais próprios), cada bloco ganha um cabeçalho com o nome, a largura em palavras (`widthLabel`: Inteira, Metade, 1/3...) e Ocultar ou Remover.

**O que vale em cada plano:**

- **Todos os planos:** ocultar, mostrar e somar blocos. Fora do Avançado, a disposição é sempre a do modelo, sem os ocultos (o vizinho da mesma fileira ocupa o espaço, `hideBlock`) e com os blocos somados no primeiro espaço livre (`fixedGrid`). O servidor grava a mesma conta (`saveDashboardLayout`).
- **Avançado:** também move pelo título, muda o tamanho pelo canto e tem "Arrumar grade".

Mexe só nos rascunhos (`useMetricPrefsState` e `useDashboardLayout`); o que pode e o que grava continua em `metric-prefs.ts` e `layout/model.ts`. Links internos e o voltar pedem confirmação em janela própria; fechar ou recarregar usa o aviso nativo do navegador, porque não há outra forma. Esc numa lista volta ao resumo; no resumo, descarta como o Cancelar. A posição do card segue a ordem padrão, então arrastar uma métrica destaca a fileira inteira; na fileira única da grade, as vagas viram um "+ Card" no fim.

### Páginas ocultas e páginas personalizadas

No editor do dashboard (`features/dashboards/editor/DashboardEditor.tsx`, aba Páginas), a pessoa oculta qualquer página e cria páginas personalizadas. Vale em todos os modelos e em todos os visuais: a página personalizada é uma grade comum, desenhada dentro da moldura do visual (Lavanda, Pulso, Noturno, Areia, Fachada), e cada visual mostra o nome dela no próprio menu (`page-names.tsx`).

- **Ocultar (todos os planos).** O olho de cada linha marca a página como oculta (`dashboard_pages.hidden`). Ela sai das abas do painel, do link do cliente e do PDF, e continua na lista do editor, com a ordem e os blocos dela, para mostrar de novo. Sempre sobra uma página visível: a tela trava o último olho, o servidor recusa (`dashboard:no_visible_page`) e o banco também. `DashboardDetail.pages` são só as páginas que aparecem; `allPages`, `hiddenPages` e `pageTitles` ficam para o editor e o servidor (`features/dashboards/model.ts`). No link do cliente, `withoutHiddenPages` tira também o nome e os blocos das ocultas antes de qualquer coisa ir para o navegador.
- **Página personalizada (Avançado e Personalizado).** São cinco vagas fixas do catálogo, `personalizada-1` a `personalizada-5` (`features/templates/custom-pages.ts`), com plano mínimo Avançado: o limite por dashboard é o número de vagas, e o nome (até 40 caracteres) fica em `dashboard_pages.title`. Ela nasce em branco e é montada pelo Personalizar ("Adicionar gráfico": cards por plataforma, blocos pedidos e Pedir ao Vyz); os blocos ficam em `dashboards.layout`, como os de qualquer aba. Criar grava na hora (`addDashboardCustomPage`), para a pessoa já montar a página; ocultar, renomear, reordenar e apagar esperam o Salvar (`updateDashboard`, com as regras em `pages-change.ts`). Apagar leva os blocos junto. Nos outros planos o botão aparece trancado, com "Disponível no Avançado", o servidor recusa (`plan:custom_page`) e o banco também (`plan:page`, pelo plano mínimo da vaga).
- **Em branco.** Quem monta o dashboard vê o convite "Adicionar gráfico". Para quem só vê (link do cliente, visualizador) e no PDF, a página personalizada sem bloco não aparece. "Restaurar padrão" do Personalizar não mexe nas páginas personalizadas.
- **Baixar de plano.** As páginas personalizadas que já existem ficam (dá para ocultar, renomear e apagar); criar outra pede o Avançado de novo.
- **Bancadas.** `/dev/painel?tela=editor&plano=avancado&aba=paginas` (com `&personalizadas=Nome A,Nome B` e `&ocultas=funil`) e `/dev/templates?visual=lavanda&personalizadas=Resumo,Extra&blocos=1&ocultas=criativos` (com `&pdf=1` para ver as folhas do PDF).

O app nativo não lê as páginas do dashboard (tem a tela própria dele), então nada disso muda nele.

### Dashboard interativo

Clicar filtra o dashboard inteiro. Os filtros ficam só na URL (`campanha`, `anuncio`, `plataforma`, `de`, `ate`), nunca no dashboard: `features/analytics/filters.ts` lê, escreve e decide o que cada clique faz. Dados reais: o servidor recorta as linhas do armazém e agrega de novo (`features/analytics/filtered.ts`), antes de ocultar o investimento; cada combinação tem entrada de cache, e as linhas têm a delas. Amostras: `features/metrics/filter-dataset.ts` recorta o Dataset, no navegador; galeria e métricas novas passam pelo servidor. A visualização onde se clica ignora a própria dimensão, para destacar o escolhido.

Nunca há número aproximado nos dados reais: o que as linhas não têm continua no total, com o selo "não filtrado por". Público, posicionamento, dispositivo, região, hora e produtos não têm campanha; anúncio não tem visualização da página, carrinho nem checkout; alcance não soma entre campanhas nem anúncios. Com um trecho de dias, a comparação usa os mesmos dias do período anterior. O comparativo de criativos ignora os filtros. Só a abertura da página conta: filtrar, limpar e trocar o período não contam visita do link nem gravam "dashboard visto" (`lib/navigation.ts` no painel; `sec-fetch-dest: empty` no link, que não manda Referer).

Nas amostras, cada anúncio simulado pertence a uma campanha do modelo e os números fecham por campanha (`linkToModel` e `scaleByCampaign` em `creatives/sample.ts`); as campanhas fecham com os cards (`closeCampaigns` em `metrics/source.ts`). A curva diária de uma campanha sai por proporção, porque o modelo não guarda campanha por dia. A frequência também é por campanha (`campaignFrequencies` em `metrics/compute.ts`), e as de cada plataforma fecham com a do card.

### Métricas novas do Personalizar

`features/analytics/live-metrics.ts` define de onde vem cada métrica, como é calculada e o texto que explica; cards, tabelas e o catálogo leem daí, e as novas entram desligadas. Meta: contagens por anúncio somam `insights_ad_daily`; página de destino, carrinho e checkout vêm das linhas por campanha e conta. Google: tudo das campanhas (`insights_campaign_daily`), porque Performance Max e Shopping não têm linha de anúncio. O `rollup_account_insights` não usa essas colunas. Custo por ThruPlay e CPV usam só o investimento de vídeo, e tempo médio é segundos totais ÷ reproduções. Resultados vira card só com um tipo de resultado no período; a tabela mostra por campanha. A lista do investimento oculto (`SPEND_FIELDS`) sai das mesmas definições. Eventos da Meta sem contagem em dobro: um campo por evento, em `features/sync/meta-actions.ts`.

### Página de Criativos

A profundidade vem de `ENTITLEMENTS[tier].creatives` (Básico: lista; Padrão: galeria; Avançado e Personalizado: galeria + comparativo), e a página é de todos os planos. `features/analytics/creatives/access.ts` corta os dados no servidor, depois do cache e do investimento oculto: o Básico só recebe os campos da lista, e os dias por anúncio só vão no Avançado, na aba Comparativo. Galeria e comparativo são carregados sob demanda; as amostras com blur (`LockedSamples.tsx`) têm dados fixos de exemplo e nunca aparecem no link compartilhado. As contas do comparativo ficam em `compare.ts`, e o texto de "Gerar análise" em `features/agent/engine/creative-analysis.ts`, só com números calculados. Endereço: `?pagina=criativos&criativos=comparativo&anuncios=a,b,c`.

A página tem abas de dentro, em todos os visuais (`creatives/tabs.ts`, `CreativesTabs.tsx`): **Galeria** (a principal: no Básico, a lista), **Comparativo** e **Conteúdo**. O Comparativo é aberto no plano que tem o recurso; nos outros aparece travado, com a amostra e o caminho para liberar, só no painel (no link compartilhado a aba não existe). O Conteúdo (os posts do orgânico) aparece quando o dashboard tem a página `conteudo`. As páginas antigas `criativos-ao-vivo` (o comparativo, que era um recurso à parte) e `conteudo` continuam gravadas nos dashboards como estavam, sem migração: com a página `criativos` no dashboard, elas saem da navegação (`navPages`) e o link antigo (`?pagina=conteudo`) abre Criativos na aba certa (`creativesLanding`); sem a página `criativos`, seguem como páginas. No comparativo, cada criativo aparece com a imagem dele (vídeo: a capa; sem imagem, a miniatura neutra): nos cards, em quem escolhe o anúncio, no topo de cada coluna da tabela, na evolução e na análise. Com as contas ligadas nos modelos montados (sem os dias por anúncio do dashboard de uma conta só), o Comparativo é o ranking, o duelo e a fadiga (`skins/CriativosAoVivo.tsx`), também com as imagens. Na tela do dashboard a Galeria não rola: os cards que não cabem viram telas (`PagedGrid.tsx`, `gridFit`), na página por plano, no bloco "Anúncios do período" (`widgets/CreativesWidget.tsx`) e na Galeria de cada visual (`skins/CreativeViews.tsx`); o Comparativo e o Conteúdo rolam dentro da própria área, nunca a página. Dashboards de amostra usam a mesma página só nos modelos com Meta (`sample.ts`); TikTok, YouTube e só Google mantêm o widget do modelo. Nas amostras, anúncios e métricas novas seguem a escala do modelo: com outras plataformas de anúncios, a parte da Meta, e os cards da aba Criativos também; as métricas novas levam "· Meta" no nome. Nas amostras elas existem só como card, porque as tabelas vêm do simulador do modelo.

Link com investimento oculto: `redactSpend` (`features/analytics/aggregate.ts`) tira no servidor o investimento e tudo de onde ele dá para recalcular (CPM, CPC, CPA, ROAS, custo por etapa). Campo novo com um desses nomes já nasce coberto, porque ele varre a estrutura inteira.

## 7. Autenticação

- Supabase Auth com cookies `httpOnly` (o navegador nunca lê o token). `NEXT_PUBLIC_COOKIE_DOMAIN=.vyzualize.com.br` faz a mesma sessão valer no site e nos subdomínios.
- E-mail e senha, Google (site: OAuth com PKCE; app: idToken nativo) e Apple (app iOS). Mesmo e-mail confirmado: o Supabase liga as identidades numa conta só.
- App nativo: `Authorization: Bearer <jwt>` em `/api/v1`, com o mesmo RLS (`server/auth/bearer.ts`).

## 8. Cobrança

- Stripe, pelo Checkout hospedado (`server/billing/stripe.ts`): o cartão nunca passa pelo VYZ e não há produtos cadastrados na Stripe (as linhas saem de `features/checkout/stripe-lines.ts`). A produção está em **modo de teste** até o lançamento; o checklist do modo live está em `docs/LANCAMENTO.md`.
- `BILLING_PROVIDER=mock` no desenvolvimento. Com o mock em produção, só os e-mails de `BILLING_FREE_EMAILS` assinam (`canCheckout` em `server/env.ts`). Com a Stripe ligada, a equipe usa `CHECKOUT_SIMULATED_EMAILS` (organização de teste que nunca chama a Stripe).
- Itens: plano (anual pelo total exato, `PLAN_YEAR`) ou plano de LP (hospedagem) + itens únicos (criação de LP, dashboard sob medida, dashboard adicional). Tudo recalculado no servidor (`features/checkout/order.ts`) e conferido de novo no banco (`fulfill_checkout`).
- Enquanto `BILLING_LIVE = false` (`lib/flags.ts`), o site avisa "Simulação · não é cobrança".
- App: assinaturas e créditos pela loja (RevenueCat), mesma regra de plano do site (docs/MOBILE.md).
- Conta grátis: no `/entrar`, "Não quer comprar agora? Acesse a plataforma" leva a `/criar-conta` (e-mail e senha, Google ou Apple). A conta nasce com 7 dias de teste: recursos do Básico, só Meta Ads e 1 conta de anúncio, sem cartão (`features/workspace/trial.ts`, `server/auth/free-account.ts`, função `start_free_trial` em `docs/BANCO.md`). O resto aparece travado com o caminho para assinar (vitrine da Início, botões de conectar, página Plano). No fim do prazo o painel fica bloqueado com os dados guardados; assinar no site ou na loja substitui o teste.

## 9. Variáveis de ambiente

Lista completa e comentada em `.env.example`. As que mudam o comportamento:

| Variável | Efeito |
|---|---|
| `BILLING_PROVIDER` (`mock` ou `stripe`), `INTEGRATIONS_MODE` (`mock` ou `live`) | simulado ou real |
| `ALLOW_MOCKS_IN_PRODUCTION` | permite o simulado em produção (sem ela, o build recusa) |
| `BILLING_FREE_EMAILS` | quem assina sem pagar com o mock em produção |
| `CHECKOUT_SIMULATED_EMAILS` | equipe que testa o checkout sem chamar a Stripe |
| `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET` | cobrança (`docs/LANCAMENTO.md`) |
| `<PLATAFORMA>_CLIENT_ID`/`_SECRET`, `META_*`, `GOOGLE_*` | logins das plataformas; sem o par, o login some da tela (`docs/PLATAFORMAS.md`) |
| `CRON_SECRET` | protege as rotas `api/cron/*` |
| `WHATSAPP_*` | relatórios pelo WhatsApp; sem eles, modo simulado (`docs/WHATSAPP.md`) |
| `CLAUDE_API_KEY` | "Pedir ao Vyz" com o Claude; sem ela, vale a leitura local |
| `KV_REST_API_URL`, `KV_REST_API_TOKEN` | Redis da Upstash; sem eles, tudo funciona sem cache |
| `GOOGLE_SHEETS_SERVICE_ACCOUNT_JSON` | planilhas fechadas do lançamento (Fachada) |
| `NEXT_PUBLIC_DASH_HOST`, `NEXT_PUBLIC_LPS_HOST` | ligam os subdomínios (só depois do DNS) |
| `NEXT_PUBLIC_COOKIE_DOMAIN` | sessão compartilhada entre subdomínios |
| `REVENUECAT_*`, `APNS_*`, `FCM_SERVICE_ACCOUNT_JSON` | compras nas lojas e push do app |

Interruptores do produto ficam no código, em `src/lib/flags.ts`: `SHOW_LANDING_PAGES`, `BILLING_LIVE` e `SITE_INDEXABLE`.

## 10. Comandos

| Comando | Para quê |
|---|---|
| `npm run dev` | site e painel local (um `next dev` por pasta) |
| `npm test` / `npm run typecheck` / `npm run lint` | testes (vitest), tipos e lint |
| `npm run build` | build de produção; o `postbuild` procura marcadores pendentes |
| `npm run db:new -- nome` / `npm run db:push` | cria uma migration / aplica as migrations no Supabase |
| `npm run db:types` | regenera `src/lib/supabase/database.types.ts` |
| `npm run db:catalog` | copia planos, preços, plataformas e templates do código para o banco |
| `npm run check:google-ads` | confere as consultas da Google Ads API |
| `npm run check:unused` | arquivos, exportações e dependências sem uso (knip, `knip.json`) |
| `npm run admin:delete-account` | exclusão de dados de uma conta (`docs/EXCLUSAO-DE-DADOS.md`) |
| `npm run mmm:backfill -- --status` | fila da carga do histórico do MMM (`docs/MMM.md`) |
| `npx tsx scripts/dev/create-test-account.ts --email … [--product lp]` | conta de teste paga (simulada) |

Commits e push sempre pela conta GitHub Vyzualize.

## 11. Acessos do cliente

Para quem vende dashboard para cliente (freelancers de BI, agências): a aba **Acessos** de cada workspace (`/painel/workspaces/<id>/acessos`) mostra se o cliente está usando o dash. Vale em todos os planos.

- **Tela toda:** o link (`/r/<token>`) mostra o dashboard de ponta a ponta, encaixado na altura da tela como no painel (`PublicShell` com `bleed` e `DashboardBody` com `fullScreen`), sem margem em volta; a logo vai no topo do dashboard e o aviso de leitura, no rodapé dele. Mensagens de link inválido e modelos antigos (`d.live`) seguem com a página de margem.
- **Quem é quem:** um link por pessoa. Ao compartilhar, o campo "Para quem é este link?" grava `share_links.recipient_name`; sem nome, o link aparece como "Link …abc123".
- **Visita:** a página do link (`/r/<token>`) monta `VisitTracker` (`features/share/VisitTracker.tsx`), que manda um sinal para `POST /api/links/visita` ao abrir, ao trocar de tela, a cada 30 s com a aba visível e ao sair (`sendBeacon`). O dashboard avisa a tela aberta por `useWatchPage` (`features/share/page-watch.ts`). O servidor (`server/share/visits.ts`) ignora robôs e prévias de link (WhatsApp, Slack...), limita por IP (`share_ping_ip`) e grava por `record_share_visit`, que confere se o link vale. Uma visita por aba; volta a valer depois de 30 min parada.
- **Situação:** pela última visita: até 7 dias, usando; até 21, esfriando; depois, parado. Com link e sem visita, nunca abriu. Regras puras em `features/projects/client-activity.ts`; leitura em `server/projects/client-activity.ts` (RLS: cada membro só vê os dashboards que acessa).
- **Onde aparece:** a aba Acessos (situação, visitas em 7 e 30 dias, tempo, pessoas, linha do tempo com as telas vistas, dashboards mais vistos) e uma linha em cada cartão da lista de workspaces.
- **Pelo app:** o mesmo compartilhamento pode levar o login do cliente (`share_links.client_user_id`): ele baixa o app e vê só aquele dashboard, sem ocupar usuário do plano. O acesso nasce em `POST /api/v1/dashboards/:id/access` (`server/share/client-access.ts`) e as visitas do app entram na mesma tabela. Detalhes e as travas da senha provisória em `docs/MOBILE.md` (Acesso do cliente pelo app).
- **Mensagem pronta:** ao gerar o link no site, o modal "Compartilhar dashboard" já traz o texto para mandar ao cliente (`features/share/message.ts`, editável antes de copiar): saudação com o primeiro nome, o link do navegador e o caminho do app. "Copiar mensagem" é o botão principal; "Copiar só o link" continua lá.
- **Ver no app, sem login criado por ninguém:** `/r/<token>/app` (`app/(publico)/r/[token]/app`). O cliente entra com a conta dele (Apple, Google ou e-mail e senha criados ali mesmo, `createClientAccount`), aceita os termos e toca em "Liberar no meu app": o servidor liga a conta ao compartilhamento (`server/share/claim.ts`, `share_links.client_user_id`) e o dashboard aparece no app dela. A primeira conta fica no próprio link; se o link for repassado, a outra conta ganha um acesso só dela, que aparece em Acessos e pode ser tirado. Vale a validade do link, revogar derruba o link e o app, não ocupa usuário do plano e não cria organização nem teste grátis. Quem tem o link já vê o dashboard no navegador: ligar a conta não dá nada além disso. O link público tem o atalho "Ver no app" no rodapé. Bancada: `/dev/compartilhar?tela=modal|entrar|liberar|pronto`.
- **Aviso:** quem compartilhou recebe um push quando a pessoa abre (uma vez por dia por compartilhamento, `server/push/client-visit.ts`), se a preferência "Cliente abriu o dashboard" estiver ligada.
- **LGPD:** o rodapé do link avisa que as visitas ficam registradas. Da visita só fica o tipo de aparelho (computador, celular, tablet); nada de IP nem navegador.

