# Para o Gustavo: editor do dashboard e visuais

Teste em produção, 09/12/2026, com os dashboards do workspace CAP (Pulso, Noturno, Areia, Lavanda e Fachada) a 1440×900. Os itens abaixo tocam o editor (modo edição, "Adicionar gráfico", "Pedir ao Vyz", seções do painel) ou foram pedidos só como investigação. Não alterei nada disso.

Os caminhos são relativos a `src/`. As linhas são as da `main` em `d1ab3d3`.

## Aviso: mudança fora do editor no `GridCanvas`

`features/dashboards/layout/GridCanvas.tsx`, na renderização **antes da primeira medida e fora da edição**: a grade passou a sair em CSS (12 colunas e as mesmas posições `x/y/w/h`, uma coluna abaixo de 720px por container query) no lugar da coluna única.

- **Por quê:** em produção, o HTML do servidor ficava ~10 s com os KPIs empilhados até o JavaScript hidratar e medir a largura (Noturno e Fachada).
- **O que não mudou:** a edição e tudo o que acontece depois de medir seguem como estavam.
- **Se preferir outro caminho:** a mudança está concentrada no ramo `!wide && size == null && !editing`.

## Aviso: selo "Rastreamento" no `DashboardBody` e no Pulso (branch `feat/alertas-rastreamento`)

Alertas de erro no pixel e na coleta de eventos (`features/tracking/`). Nada do editor, do Vyz, do Astro, do tour nem do seletor de workspace mudou. Só acréscimos:

- `features/dashboards/DashboardBody.tsx`: props novas `trackingChip`, `trackingInPresent` e `trackingAlerts`. O selo é desenhado ao lado do `syncStamp`, nos dois lugares em que ele já aparece, e some no modo Apresentar (`!presenting`), a não ser com a opção do dashboard ligada. `trackingAlerts` segue para o `SkinView` pelo mesmo caminho de `syncHours`.
- `features/dashboards/SampleDashboard.tsx`: só repassa as três props.
- `features/dashboards/skins/shared.tsx` (`SkinProps.trackingAlerts`), `skins/Pulso.tsx` (repassa `tracking` para `AttentionPanel` e `ActionsPage`) e `skins/PulsoParts.tsx`:
  - `attentionOf(ctx, syncHours, tracking)` acrescenta os alertas de severidade alta, com `kind: "rastreamento"` e o ícone `Activity`;
  - o desenho da lista e a coluna de status não mudaram.
- **Se quiser outro lugar para o selo nos visuais:** basta mover o `{trackingChip}`. O componente é `features/tracking/TrackingChip.tsx`.

## Aviso: assistente VYZ responde sobre rastreamento (mesma branch)

Uma intenção nova no motor local. Não mexi nas outras intenções, na voz, no mascote nem no desenho do drawer. O que mudou:

- `features/agent/engine/types.ts`:
  - `AgentContext.tracking` (os alertas abertos no escopo do selo e o endereço do painel);
  - `AgentAnswer.link` (botão de link no card; diferente de `action`, não navega sozinho).
- `features/agent/engine/local.ts`:
  - `isTrackingQuestion` reconhece pixel, evento, coleta, rastreamento, API de Conversões, CAPI, "vendas sumiram" e "conversão não aparece";
  - `tracking(ctx)` cobre os três estados: nunca verificado, tudo certo e com alertas (até 3, os mais graves primeiro);
  - `respond` virou `isTrackingQuestion ? tracking : route` (o corpo antigo, sem mudança, agora em `route`);
  - com alerta aberto, duas perguntas de `TRACKING_SUGGESTIONS` entram nas sugestões das outras respostas;
  - o texto do "Ainda não sei responder" agora cita os alertas de rastreamento.
- `features/agent/AnswerCard.tsx`: desenha `link` (ícone `ArrowUpRight`) abaixo do "Mostrar no painel". O card aparece também quando só há `link`.
- `features/agent/AgentProvider.tsx`: `getAgentContext(dashboardFocus(), openDashboardId())`. O dashboard aberto vai sempre, com ou sem filtro, para o escopo do rastreamento. O recorte por filtro continua igual.
- `server/agent/context.ts` e `server/agent/actions.ts`:
  - `loadAgentContext` ganhou o 4º parâmetro `openDashboardId`;
  - o contexto lê `agentTracking` (`server/tracking/queries.ts`) com o cliente de quem pergunta: o dashboard aberto ou, fora dele, as contas Meta do workspace atual.
- `app/api/v1/agent/route.ts`: passa o `dashboardId` do app como escopo do rastreamento. O app não recebe o `link`.
- Testes em `features/agent/engine/tracking.test.ts` (arquivo novo; `local.test.ts` não mudou).
- **Ficou de fora:** as sugestões iniciais do drawer vazio (`SUGGESTIONS` em `AgentDrawer.tsx`) continuam fixas, porque o drawer ainda não tem o contexto antes da primeira pergunta. Para mostrar as de rastreamento ali quando houver alerta, o drawer precisaria buscar o contexto ao abrir.

## Aviso: Esc, metas e convites (mesma branch, 16/12/2026)

Achados do teste de gestor. Toquei no mínimo perto do seu código:

- **Esc com o assistente aberto** (`features/agent/AgentDrawer.tsx`):
  - `onEscapeKeyDown={escapeToModal}`: com um `<dialog>` nativo aberto por cima (painel de Rastreamento, qualquer `Modal` do kit), o Esc fecha só esse modal e o assistente fica. Com um popover do Radix aberto dentro do modal, o Esc fecha só o popover;
  - `onInteractOutside`: clicar no modal da frente não fecha o assistente;
  - `components/ui/kit.tsx` (`Modal`): `pointer-events: auto` no `<dialog>`, porque o Radix modal põe `pointer-events: none` no `body` e os cliques no modal por cima paravam de funcionar.
- **Meta de custo no contexto do assistente** (`server/agent/context.ts`): o `select` lê também `metric_goals`, e os números de amostra usam `objectiveCostGoal` (a meta "máximo" de custo de "Metas por métrica" vale; sem ela, o `goal_cents`). As respostas não mudaram.
- **Convites "Defina a verba do mês", "Defina o alvo" e "defina a margem"** viraram link para `/painel/dashboards/<id>/editar?aba=metas&campo=verba|meta|margem` (componente `features/dashboards/TargetInvite.tsx`; o contexto dos widgets ganhou `editId`, só com permissão de editar e fora do Apresentar). No modo edição nada mudou. O `Invite` de `widgets/Widgets.tsx` (o do Padrão VYZ) é o mesmo componente, e o Astro não tem convites.
- **Escolha do visual** (`features/dashboards/VisualBlurb.tsx`): cada visual mostra "Gráficos livres" (Vyz) ou "Cards por plataforma" (os com moldura, por `isFramedSkin`). O texto aparece também no primeiro acesso (`onboarding/LayoutCard.tsx`), que usa o mesmo `VisualBlurb`. Se o Vyz deixar de montar páginas livres, ou se um visual com moldura passar a aceitar gráficos livres, é só mudar `visualEditing`.

## Aviso: período do dashboard no `DashboardBody`

Para corrigir o período personalizado (o calendário mandava só "N dias" e a consulta usava "hoje − N dias"), mexi em `features/dashboards/DashboardBody.tsx` só no trecho do período, nada do modo edição:

- o `range` inicial vem da URL (`spec.settings.range`, de `?inicio=&fim=`);
- `days` e `currentRange` saem de `dashboardRanges` com o `range`;
- o `onChange` do `DateRangePicker` passa as datas em `onPeriodChange` (4º argumento);
- `periodNote` mostra as datas e só fala em maturação quando o período chega aos últimos dias;
- na barra do topo dos visuais, os controles descem para a linha de baixo abaixo de 1000px (antes, 1150px). A 1440 com a barra lateral aberta a área fica perto de 1150, e o seletor podia pular de lugar entre um carregamento e outro.

A conta do intervalo agora é uma só: `features/analytics/ranges.ts` (`dashboardRanges`, `rangeText`, `maturingDaysIn`).

Ficou só para conferir no Padrão VYZ (Vyz): o bloco "Desempenho diário" com "Custo por venda" num período curto e com poucos dias de venda fica com a linha toda em R$ 0 (dias sem venda não têm custo). O desenho do Vyz é seu; o dado chega certo.

## Astro: CTR e minigráficos de razão (itens 28 e 29 do teste)

Mudei a regra geral e o Astro ficou de fora, por ser seu:

- **CTR (link):** o dado do dashboard agora usa cliques no link (Meta) em `clicks`, `ctr` e `cpc`, e os rótulos viraram "Cliques no link", "CTR (link)" e "CPC (link)" (`features/metrics/definitions.ts`). O Astro escreve "CTR" fixo em `skins/Astro.tsx:135` e `skins/AstroPanels.tsx:177`, `:429` e `:491`. Sugestão: usar `label(ctx, "ctr")` (já devolve "CTR (link)").
- **Minigráfico de razão** (custo por venda, ticket, ROAS): dia sem denominador não entra na série (antes, entrava 0 e a linha despencava). A regra está em `valuedDays` (`features/metrics/compute.ts`) e vale em `skins/shared.tsx` (`daily`) e no card padrão. O Astro monta a série direto em `skins/Astro.tsx:130` (`series(days, id)`). Sugestão: `series(valuedDays(days, id), id)`.

## 10. "Adicionar gráfico" só tem "Pedir ao Vyz" e Linha/Barras/Área no Padrão VYZ

**Proposital, mas limita os outros visuais.** Na primeira aba de um visual próprio (skin), a grade é a do visual e só aceita blocos dele e cards de plataforma.

**Onde:**
- `features/dashboards/DashboardBody.tsx:262`: `gridTab` exclui `active === t.pages[0]` quando há `t.skin`. Por isso `askHost` fica `undefined` (263–299) e o `AskInput` não aparece (`MetricEditor.tsx:796`).
- `DashboardBody.tsx:301`: `hasGrid` não exclui a primeira aba, então "Gráficos" e "Adicionar gráfico" aparecem, mas só com a lista de cards (`MetricEditor.tsx:815–826`).
- Linha/Barras/Área vêm de `chartKindsOf(blockSpec(...))` (`DashboardBody.tsx:311`). `blockSpec` (`layout/chart-kind.ts:24–29`) só reconhece `c:*` e `wN`; os blocos `s-*` dos visuais dão `null`.
- `layout/page-rules.ts:15–25`: a aba do visual aceita só `kindOf(id) === "skin"` e cards de métrica, nunca `c:*`.
- `skins/SkinGrid.tsx:52–71`: só monta nós para `SKIN_BLOCKS` e `parseMetricCardId`. Um bloco `c:*` ficaria sem conteúdo.

**Correção sugerida (mesmo fluxo em todos os visuais):**
1. `page-rules.ts:18`: aceitar também `kindOf(id) === "custom"`, validado por `customAllowed(id, t.sources, hideSpend)`.
2. `SkinGrid.tsx` (laço das linhas 61–71): desenhar os ids `c:*` com o mesmo componente que o `GridPage` usa para blocos pedidos (`customSpec` → widget), com a paleta do visual.
3. `DashboardBody.tsx:262`: tirar a exclusão de `t.pages[0]` (manter só `isSkinPage`).
4. Conferir `grid.insert` com o layout do visual.
5. O tipo de gráfico (`setChart`) passa a valer para os `c:trend:*` adicionados. Os `s-*` nativos seguem sem troca, a não ser que se mapeie um `type` para eles.

## 11. "Cards por plataforma" mostra Google Ads, GA4 e Instagram sem conta ligada

**Causa:** as abas saem das fontes do modelo (`t.sources`), não das contas ligadas.

**Onde:**
- `layout/LayoutEditor.tsx:64`: `metricPlatforms(sources)`.
- `layout/platform-metrics.ts:137–139`: só filtra plataformas que têm métricas.
- `DashboardBody.tsx:326`: passa `sources={t.sources}`.
- Já existe `linkedPlatforms?: PlatformId[]` em `DashboardBody` (`:141`), vindo de `server/dashboards/real-data.ts:50`. Hoje só é usado no cabeçalho (`:420`). Também há `ds.adPlatforms`.

**Correção sugerida:**
- `DashboardBody.tsx:326`: `sources={isReal && linkedPlatforms ? t.sources.filter((s) => linkedPlatforms.includes(s)) : t.sources}`. Na amostra, continua tudo.
- Usar a mesma lista em `metricAllowed` (`LayoutEditor.tsx:93`) e no `sources` do `askLayout` (`DashboardBody.tsx:288`). Hoje o "Pedir ao Vyz" também propõe blocos de contas não ligadas.
- Opcional: mostrar as não ligadas apagadas, com "Ligar conta" para /painel/contas.

## 12. O card adicionado entra no fim da página, sem aviso nem rolagem

**Onde:**
- O botão + está em `layout/LayoutEditor.tsx:129` (`state.add(id)`), ligado em `DashboardBody.tsx:325` a `grid.add(active, id, undefined, kpiN)`.
- A posição é decidida em `layout/useDashboardLayout.ts:68–74`. Fora do Avançado, `fixedGrid` → `withAddedBlocks` acrescenta no fim (`layout/model.ts:334–342`); no Avançado, `firstFree` (`model.ts:295–303`).
- Já existe um destaque reaproveitável: `BlockLine.reveal` (`MetricEditor.tsx:589–593`), `[data-block=id]` (`GridCanvas.tsx:451`) e `setHighlight`.

**Correção sugerida:** depois do `grid.add`, chamar `notify("Card adicionado ao fim da aba", "ok")` (`@/components/ui/Toast`). Em seguida, num `requestAnimationFrame`, rolar até o card e destacá-lo:

```ts
document.querySelector(`[data-block="${CSS.escape(id)}"]`)?.scrollIntoView({ behavior: "smooth", block: "center" });
edit.editor?.setHighlight(id);
```

Opcional: anunciar para leitor de tela pelo `announcement` de `MetricEditor.tsx:203`.

## 13. Areia: ao entrar na edição, a página vira uma coluna só

**Causa provável (falta medir):**
- Fora da edição, a primeira aba do Areia é o trilho do funil (`pipeline`, grades próprias). Na edição, passa a ser a `SkinGrid`/`GridCanvas`: `skins/Areia.tsx:397–401`.
- O `GridCanvas` cai para uma coluna quando a largura medida é menor que 720px: `GridCanvas.tsx:135–136` e `layout/model.ts:15` (`GRID_MIN_WIDTH = 720`).
- Na edição, a página perde 412px à direita (`MetricEditor.tsx:317`, `EDITING_PAD … xl:pr-[412px]`, aplicado em `DashboardBody.tsx:740`). Com a barra lateral do app e o `px-6` do Areia (`Areia.tsx:341`), num notebook a largura fica abaixo de 720.
- Para confirmar: medir o `clientWidth` de `[data-edit-anchor]` no Areia em edição.

**Correção sugerida (uma das duas):**
- (a) Baixar o limite na edição: `wide = width >= (editing ? 560 : GRID_MIN_WIDTH)`.
- (b) Manter o `pipeline` também na edição e deixar ocultar/mostrar só pelo painel. O `present` (`Areia.tsx:281`) já respeita `grid.items`.

## 14. Padrão VYZ: "Tudo cabe numa tela" não muda, e "o catálogo não tem barras"

**a) "Tudo cabe numa tela"**

**Causa:** a contagem de telas não usa a altura que a edição desenha. `paginate`/`fitRows` espremem as fileiras de `ROW=28` até `FIT_MIN_ROW=22` (`layout/model.ts:12`, `187–189`, `199–214`). Um gráfico a mais continua "cabendo" porque as linhas encolhem, mas na edição a grade aparece na altura padrão (`editRows`, `GridCanvas.tsx:166`). Com largura abaixo de 720, `free` fica `null` e a contagem não é recalculada.

**Onde:**
- O texto está em `MetricEditor.tsx:635` (`ScreenStatus`, 627–642), mostrado na `HomeView` (`:663`).
- A conta está em `GridCanvas.tsx:157–164` (`screenBreaks`) e vai ao painel por `editor.setScreens`. A medida vem de `useFitHeight` (`GridCanvas.tsx:142`); `screenBreaks` fica em `model.ts:353–360`.

**Correção sugerida:**
- Calcular `screens` com a altura padrão, ou dizer "cabe, com os blocos mais baixos" quando só cabe abaixo de `ROW`.
- Trocar o texto quando `screens` for `null` em vez de esconder.
- Conferir que o status aparece depois do `add`: hoje o painel fica na view "blocks", onde ele não é mostrado.

**b) "o catálogo não tem barras"**

**Causa:** a IA não vê tipos de gráfico. A opção Barras existe só no editor.

**Onde:**
- O catálogo enviado ao Claude está em `server/dashboards/ask-prompt.ts:43–69`. O item 2 diz "Linha dia a dia de uma métrica: c:trend:<métrica>", sem barras nem área.
- O schema da resposta (`features/dashboards/ask/ai-plan.ts:39–53`) não tem `chart`, e `fromAi` (69–94) não repassa nenhum.
- O tipo só é escolhido depois, à mão: `ask/AskBar.tsx:237–240` e `ChartKindPicker` (`MetricEditor.tsx:742`).

**Correção sugerida:**
- `chart: z.enum(["line", "bar", "area"]).optional()` no `AiPlanSchema` e no `PlannedBlock`.
- Em `ask-prompt.ts:54`: "série por dia (c:trend:<métrica>), desenhada como linha, barras ou área (campo chart)".
- Em `fromAi`, repassar `chart` quando `chartKindsOf(spec).length > 1`.
- No `AskBar`, usar esse valor como inicial de `kinds`.

## 15. Pulso: etiqueta "Pico" cortada à esquerda e "Status · 3 dias" em 4 linhas

**a) "Pico" (hipótese, não reproduzida)**

**Causa:** o gráfico vai de ponta a ponta (`margin` 0) dentro de uma seção com `overflow-hidden rounded-[24px]` (`skins/Pulso.tsx:333`). Com o pico perto do início, a etiqueta encosta em `bx = 0` e o canto arredondado corta. A dica de hover (`ChartTooltip`, `skins/bklit-blocks.tsx:553`) também é cortada.

**Onde:** `Pulso.tsx:355` (`pin.caption`) e o posicionamento em `bklit-blocks.tsx:487–492` (`PinnedPoint`).

**Correção sugerida:**
- Prender a etiqueta com respiro: `const PAD = 16; bx = Math.min(Math.max(PAD, …), Math.max(PAD, innerWidth - boxW - PAD))`.
- Ou dar `px-3` ao `ChartTheme` (`Pulso.tsx:344`).
- Para a dica, usar `overflow-clip` só no fundo decorativo, ou portal.

**b) "Status · 3 dias"**

**Causa:** a largura fixa de 92px (84 úteis) não cabe o cabeçalho em maiúsculas com `tracking-wide`, nem chips como "Sem resultado em 3 dias".

**Onde:** `skins/PulsoParts.tsx:99` (`th … w-[92px]`). O chip está em 71–79, os textos em 53–55 e a célula em 112–114.

**Correção sugerida:**
- `w-[128px] whitespace-nowrap` no `th`, ou o rótulo "Status (3d)" com `title`.
- Encurtar os chips ("Sem resultado", "Custo subindo", "Sem gasto"), já que os 3 dias estão no cabeçalho.

## Complemento 3: o que ficou para o Gustavo

### 5. Astro: rótulos dos cards do topo cortados a 1440px ("Custo por l…", "Taxa de co…")

**Causa:** são 7 cards numa fileira. O rótulo está numa linha só, com `truncate`, e a variação fica ao lado, na mesma linha, então sobram ~80px para o nome.

**Onde:** `skins/AstroParts.tsx:386–392` (o `<p>` com o ícone e o `<span className="truncate …">{k.label}</span>`, e o `DeltaBadge` na mesma linha).

**Correção sugerida (uma das duas):**
- Deixar o rótulo quebrar em 2 linhas: trocar `truncate` por `line-clamp-2 leading-tight` e alinhar a linha com `items-start`. A variação continua à direita.
- Ou um rótulo curto no card, com o nome inteiro no `title`: `short?: string` no `Kpi` ("CPL", "CPA", "Conversão"), mostrado quando o card tem menos de ~200px (`@max-[200px]`). O `title`/`aria-label` continua com o nome inteiro.

### 8. Cor da variação "boa" no modo de edição

**Já corrigido fora do Astro:** os cards do catálogo (a aba Funil do Astro usa os mesmos) pintavam a variação boa com a cor da marca (`text-accent`). No Astro, a marca é rosa, e "+348%" na taxa de conversão parecia vermelho, mas o sentido estava certo. Agora a cor é um verde fixo (`features/metrics/tone.ts`) em `widgets/Widgets.tsx`, `widgets/Detail.tsx` e `CreativeDetail.tsx`.

O `DeltaBadge` do próprio Astro já usa verde e vermelho fixos (`--a-good`/`--a-bad`), e o mapa de "subir é bom" está certo:
- **bom ao subir:** taxa de conversão, CTR e ROAS (`better: "up"`);
- **ruim ao subir:** custos (`invert: true`).

**Falta (editor):** `layout/LayoutEditor.tsx:184` usa a mesma regra (`good ? "text-accent" : "text-error-fg"`). Trocar por `good ? GOOD_TEXT : "text-error-fg"` (`import { GOOD_TEXT } from "@/features/metrics/tone"`).

### 9 e 10. Instagram e "Custo por conversão × alvo" no Astro

As duas abas usam o código comum (`analytics/organic` e o gráfico de linha do catálogo), não o do Astro, e foram corrigidas aqui:
- rótulos do orgânico coerentes;
- dia sem conversão fica em branco no gráfico de linha.

Se o Astro tiver um gráfico próprio de custo por dia, a regra é a mesma: usar `gappedSeries` (`metrics/compute.ts`) ou `valuedDays`, como já sugerido na seção "Astro: CTR e minigráficos de razão".
