# VYZ · App nativo (iOS e Android)

Versão atual: **1.0.0, build 15** (`apps/mobile/app.json`: `version`, `ios.buildNumber`, `android.versionCode`).

## Arquitetura

```
/                       site, painel e a API do app (Next.js)
  src/app/api/v1/       API do app: me, workspaces/:id (dashboards, dashboard-options, clients, insights,
                        tarefas, otimizações, store-plan), dashboards/:id (+ access, visit), shared/insights,
                        notifications, agent, account (DELETE e password), push-tokens, store/sync
  src/app/api/webhooks/revenuecat/   compras da loja: créditos e assinatura do plano
  src/server/auth/bearer.ts          "Authorization: Bearer <jwt do Supabase>" (mesmo RLS do site)
packages/shared/        tipos da API, créditos, planos da loja, termos proibidos no iOS (site e app)
apps/mobile/            app Expo SDK 58 (React Native, Expo Router)
  src/app/              telas (Expo Router): entrar; abas por visão; e, por cima delas, dashboard, criar
                        dashboard, compartilhar, cliente, A Fazer, conversa com o VYZ, conta e notificações
  src/screens/          telas que mudam com a visão: Início do parceiro e do cliente, Conta, senha nova
  src/ui/               kit (botão, campo, folha...), movimento (motion.tsx), barra de abas, cartões
  src/lib/              supabase (sessão no Keychain/Keystore), api, query (leitura com memória), workspace
                        (quem entrou e em que visão), auth, purchases (RevenueCat), push, visit
  scripts/audit-bundle.mjs           auditoria de termos antes de cada envio
  store/                LOJAS.md, textos, imagens, pacotes-lojas.csv e gerar/build.sh
```

- **Sem `ios/` e `android/` no git:** as pastas nativas são geradas pelo `expo prebuild` (ignoradas em `apps/mobile/.gitignore`). Configuração nativa vai no `app.json` e no `app.config.js`, nunca à mão.
- **Mesmo backend:** o app fala com o mesmo Supabase (login) e com a API do site (dados já calculados no servidor). Nenhuma regra de negócio no app.
- **Login:** e-mail e senha; Google nativo (idToken); Apple nativo no iOS (nonce SHA-256). Os tokens viram sessão via `signInWithIdToken`. Sem modo convidado.
- **Exclusão de conta:** Conta (avatar do Início; no cliente, aba Conta) > Excluir conta > `DELETE /api/v1/account`. A propriedade dos workspaces passa a outro membro; sem equipe, a assinatura é encerrada. Faturas ficam (fiscal), sem vínculo pessoal. O que ainda falta nesse caminho está em `docs/PENDENCIAS.md`.
- **Créditos:** só pela loja (RevenueCat). O webhook credita em `credit_ledger` (só cresce); o saldo (`credit_balances`) vale no app e no site. Produtos em `packages/shared/src/credits.ts`.
- **Push:** token nativo (APNs/FCM) em `push_tokens`; o envio sai do nosso backend, respeitando as preferências de cada pessoa (seção Notificações).

## Duas visões: parceiro e cliente

O mesmo app serve dois públicos. `GET /api/v1/me` diz quem entrou e `src/lib/workspace.tsx` escolhe a visão (`mode`):

| | Parceiro (quem contrata o VYZ) | Cliente do parceiro |
|---|---|---|
| Quando | tem organização (`me.workspaces`) | não tem organização e recebeu dashboards (`me.shared`) |
| Abas | Início · Dashboards · [VYZ] · Destaques · Clientes | Início · Destaques · Conta |
| Vê | a carteira inteira, A Fazer, clientes, plano | só os dashboards que recebeu e os destaques deles |
| Conta | pelo avatar do Início (`/conta`) | aba Conta (`/perfil`), sem plano nem créditos |
| VYZ (conversa) | botão do meio da barra, barra "Pergunte ao VYZ" do Início e dentro do dashboard | não tem nesta versão |

Quem tem organização e também recebeu um dashboard de outro parceiro fica na visão de parceiro, com a seção "Compartilhados com você" no Início.

Telas do parceiro:
- **Início** (`screens/HomePartner.tsx`): barra "Pergunte ao VYZ", carteira da semana (soma do `pulse`), carrossel "Pede atenção", A Fazer, situação de uso dos clientes e dashboards recentes. A carteira soma todos os dashboards do workspace (até 100, o teto do maior plano, lidos em fila de 8: `PULSE_MAX` e `pooled` em `src/server/insights/load.ts`); se um dia não couberem todos, a resposta traz `coverage` e o rodapé do cartão diz quantos entraram.
- **A Fazer** (`a-fazer.tsx`): as tarefas abertas. O VYZ só sugere: tarefa com mudança de campanha traz `suggestion` (o que mudar, de → para, passo a passo e o link do gerenciador) e a pessoa responde com **Vou fazer**, **Já fiz** ou **Ignorar** (status em andamento, concluído ou cancelado). Nada é aplicado na conta de anúncios pelo app; `actionText` e `runs` da API ficam vazios para o botão de aplicar sumir também nas versões antigas.
- **Dashboards** (`(tabs)/dashboards.tsx`): gerenciar (busca, filtro por cliente, números da semana, quem tem acesso e última visita), criar (`dashboards/novo.tsx`, 4 passos: objetivo, visual, cliente e contas, nome) e compartilhar.
- **Destaques** (`(tabs)/destaques.tsx`): central do que o VYZ encontrou, por prioridade ou por cliente, com período e o pulso das contas.
- **Clientes** (`(tabs)/clientes.tsx` e `clientes/[id].tsx`): carteira pela situação de uso; por dentro, dashboards, pessoas com acesso e as visitas.
- **Compartilhar** (`compartilhar.tsx`): gera o acesso do cliente (ver abaixo).

Leitura com memória (`src/lib/query.ts`, `useApi`): cada tela mostra na hora o que já foi lido e atualiza por trás; `invalidateApi` relê o que mudou depois de criar, compartilhar ou tirar acesso. Sair da conta limpa tudo.

Movimento (`src/ui/motion.tsx`, Reanimated): entrada em cascata (`Enter`), toque com mola (`PressScale`), número que conta (`CountUp`), anel que respira no botão do VYZ (`Breathe`), pulso de carregamento (`Pulse`). A barra de abas (`src/ui/TabBar.tsx`) é uma pílula flutuante (vidro do sistema no iOS 26+), com a marca da aba ativa deslizando e o VYZ no meio.

Abertura: um logo só. A tela nativa (`expo-splash-screen` no `app.json`) mostra o wordmark VYZ de `assets/images/splash-icon.png`, gerado por `store/gerar/artes.mjs`; enquanto o app descobre quem entrou, a tela `Opening` (`src/app/(app)/_layout.tsx`) desenha o mesmo wordmark no mesmo lugar e tamanho, pulsando. `SPLASH_WIDTH` (`src/ui/Wordmark.tsx`) e o `imageWidth` do `app.json` mudam juntos.

## Acesso do cliente pelo app

O parceiro compartilha um dashboard pelo app de dois jeitos, na mesma tela:

- **Sem e-mail (o padrão, desde o build 14):** sai o link com a mesma mensagem pronta do site (`shareMessage`, em `packages/shared/src/share.ts`). O cliente abre o link, entra com a conta dele (Apple, Google ou e-mail) em `/r/<token>/app` e o dashboard aparece no app dele. Ninguém cria login e senha por ele.
- **Com e-mail:** o login do cliente já sai pronto, com senha provisória. É o caminho abaixo.

1. **Compartilhar** (dashboard, aba Dashboards ou cliente): nome da pessoa, e-mail (opcional) e, se quiser, "Ocultar o investimento".
2. `POST /api/v1/dashboards/:id/access` (`src/server/share/client-access.ts`) cria o compartilhamento (um `share_links` por pessoa). Com e-mail:
   - **conta nova:** nasce com senha provisória (`Vyz-<6 letras>-<4 dígitos>`), que aparece só nessa resposta, junto com o link do navegador;
   - **quem já tem conta:** o dashboard entra no app dela, com a senha que ela já usa;
   - membro da própria equipe e acesso repetido são recusados.
3. O parceiro manda tudo pelo compartilhar do celular (WhatsApp, e-mail), com o passo a passo.
4. O cliente baixa o app, entra e, no **primeiro acesso, cria a senha dele** (`screens/NewPassword.tsx`, `POST /api/v1/account/password`). Depois vê só aquele dashboard e os destaques dele.

Pelo site o caminho é sempre o primeiro, sem login criado por ninguém: a mensagem pronta do "Compartilhar dashboard" leva o cliente a `/r/<token>/app`, onde ele entra com a conta dele (Apple, Google ou e-mail) e toca em "Liberar no meu app" (`src/server/share/claim.ts`). É o mesmo registro (`share_links.client_user_id`), então o app mostra o dashboard do mesmo jeito, na visão de cliente. Hoje o app não abre esse link sozinho: o cliente passa pela página, baixa o app e entra com a mesma conta. Abrir direto no app pede links universais (domínio associado no `app.json`, arquivos em `/.well-known` e build novo).

Marca no app (build 14): `GET /api/v1/dashboards/:id` devolve `brand` (`{ logoUrl, hideVyz }`, de `src/server/dashboards/brand.ts`). A tela do dashboard mostra a logo do cliente no topo (dashboard, depois workspace, depois organização) e fecha com "Dashboard desenvolvido pela Vyzualize" (`DASHBOARD_CREDIT`), que só some com a marca VYZ oculta (Personalizado). Vale para o parceiro e para o cliente.

Regras:
- **Não ocupa usuário do plano e vale em todos os planos.** O cliente não entra em `workspace_members` e não tem política de leitura em nenhuma tabela: o servidor confere o compartilhamento (ativo, não expirado, organização com plano) e lê o dashboard com a chave de serviço, como no link público, respeitando "ocultar o investimento".
- **Um registro, dois caminhos:** o mesmo `share_links` vale para o link do navegador e para o app. As visitas do app caem em `share_visits` (`src/lib/visit.ts`, `POST /api/v1/dashboards/:id/visit`), então a aba Acessos do site e a aba Clientes do app mostram os dois juntos. Tirar o acesso derruba o link e o app.
- **Senha provisória:** o parceiro viu a senha, então ela tem três travas: o app obriga a troca no primeiro acesso (`me.mustSetPassword`); entrar com Google ou Apple com a provisória ainda valendo troca a senha por uma aleatória; e o cron diário vence as provisórias com mais de 7 dias (depois disso, a pessoa usa "Esqueci a senha").
- Dashboard só com dados de exemplo (sem conta ligada) não pode ser compartilhado.

## Notificações

Cada pessoa escolhe o que recebe (`notificacoes.tsx`, `GET/PUT /api/v1/notifications`, tabela `notification_preferences`; sem linha, tudo ligado):

| Preferência | O que controla |
|---|---|
| Resumo da manhã | o aviso diário com o destaque mais importante (`/api/cron/digest`) |
| Atenção, Indo bem, Oportunidades | os tipos de destaque que podem virar o resumo |
| Tarefas novas | aviso quando o VYZ cria tarefas no A Fazer (parceiro) |
| Cliente abriu o dashboard | uma vez por dia por pessoa, pelo link ou pelo app (parceiro) |
| Só em dias úteis | nada no sábado e no domingo |
| Dashboards | silenciar um dashboard |

As regras são puras (`src/features/notifications/prefs.ts`). Tocar no aviso abre a tela dele: `data.screen` = `a-fazer` ou `cliente` (com `clientId`), ou o dashboard (`dashboardId`, com campanha ou métrica). O cliente de um parceiro recebe o resumo dos dashboards compartilhados com ele.

## Planos no app

Mesma regra do site (`src/features/pricing/pricing.ts` e `entitlements.ts`):

| Plano | Mensal | Anual | Workspaces (clientes) | Contas de cada plataforma por workspace | Dashboards | Usuários |
|---|---|---|---|---|---|---|
| Básico | R$ 49,90 | R$ 499,90 | até 3 | 1 | 3 | 1 |
| Padrão | R$ 149,90 | R$ 1.499,90 | até 5 | até 3 | 10 | ilimitados |
| Avançado | R$ 299,90 | R$ 2.999,90 | ilimitados | até 40 | 40 | ilimitados |

- O Personalizado (100 dashboards) é sob consulta e não é vendido na loja.
- **Textos do paywall** (`STORE_PLAN_HIGHLIGHTS`): as quatro primeiras linhas de cada plano são as quantidades, na mesma ordem e com as mesmas palavras do site (workspaces, contas de cada plataforma por cliente, dashboards e usuários). `src/features/pricing/entitlements.test.ts` confere com `planQuantities` e com os termos que a revisão da Apple recusa (os de `apps/mobile/scripts/audit-bundle.mjs`). Mudou um limite no site? Mude o texto lá também.
- Todas as plataformas em todos os planos. O paywall (`packages/shared/src/store-plans.ts`) cita as que funcionam hoje, em resumo: Meta Ads, Google Ads, TikTok Ads, LinkedIn Ads, GA4, CRMs e mais. Mudou `AVAILABLE_PLATFORMS` no site? Mude o texto lá também.
- **Produtos:** 6, `vyz_<plano>_<mensal|anual>_ate<n>`, num único grupo de assinaturas. O número do id é o antigo e não muda. A lista com preços sai de `npx tsx scripts/store/plan-products.ts` (`apps/mobile/store/pacotes-lojas.csv`).
- **Preço:** `STORE_PLAN_PRICE` (`packages/shared/src/store-plans.ts`). Só valem os pontos de preço da Apple; o anual do site é o mesmo total (`PLAN_YEAR`). Mudou o preço? Atualize também no App Store Connect e no Google Play Console.
- **Compra:** antes, o app chama `POST /api/v1/workspaces/:id/store-plan` (só o dono; workspace sem plano do site). O webhook relê o estado em `GET /v1/subscribers/:id` (precisa de `REVENUECAT_SECRET_API_KEY`) e grava em `subscriptions` (`sync_store_subscription`). Plano contratado no site muda só no site (o app avisa, sem link).
- **Usuários:** o ilimitado é `UNLIMITED_MEMBERS` = 1000 no banco e nunca aparece na tela. O banco recusa convite ou membro acima do limite (convites pendentes contam). `GET /api/v1/me` traz `unlimitedMembers` por workspace.

## Rodar no simulador

```
cd apps/mobile && cp .env.example .env   # preencher
npx expo run:ios                          # gera a pasta nativa, compila e abre no simulador
```

## Builds das lojas (local, sem EAS)

Pelo script `apps/mobile/store/gerar/build.sh` (detalhes em `apps/mobile/store/LOJAS.md`, seção 8):

```
cd apps/mobile
store/gerar/build.sh android                       # .aab assinado em store/build/
TEAM_ID=<time da Apple> store/gerar/build.sh ios   # archive e .ipa (DESTINATION=upload envia direto)
store/gerar/build.sh ios-check                     # só confere que o iOS compila em Release
```

- Antes: `.env.production.local` preenchido (inclusive `EXPO_PUBLIC_REVENUECAT_*`) e `google-services.json` na pasta do app (push no Android).
- O `build.sh ios` roda a auditoria do bundle (`node scripts/audit-bundle.mjs ios`). Os "Android" que sobram são mensagens internas de bibliotecas, fora da tela.
- **Chaves de publicação** (Apple, Play, chave de envio do Android) ficam fora do git, em `~/Documents/VYZ/Publicar`. Envio para revisão e produção só com o ok do Gustavo.

## Checklist antes de cada envio

- [ ] `ios.buildNumber` e `android.versionCode` incrementados no `app.json`
- [ ] Auditoria do bundle rodada e revisada
- [ ] Compras dentro do app anexadas à versão no mesmo envio
- [ ] Excluir conta testado de ponta a ponta
- [ ] Conta de teste do revisor (com plano ativo e um dashboard com dados) nas notas da revisão
- [ ] Rótulo de privacidade coerente (rastreamento: Não)
