"use client";

// Editor do dashboard: o próprio dashboard no centro (com o Personalizar de sempre:
// grade, métricas e "Alinhar grade") e um painel ao lado com Contas, Páginas,
// Recursos, Metas e Marca e ajustes. Tudo fica no rascunho até o Salvar; quem grava
// é o servidor (updateDashboard), que confere plano, páginas e contas de novo.
//
// Aba Páginas: a ordem das abas, ocultar e mostrar qualquer página (todos os planos; a
// oculta sai das abas e continua na lista) e as páginas personalizadas (Avançado): criar
// grava na hora (addDashboardCustomPage), para já dar para montar os blocos pelo
// Personalizar da prévia; renomear e apagar ficam no rascunho, como o resto.

import { ArrowDown, ArrowUpRight, Eye, EyeOff, GripVertical, Lock, Pencil, Plus, Trash2 } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useRef, useState, useTransition, type ReactNode } from "react";
import { PlatformIcon } from "@/components/brand/PlatformIcon";
import { ColorField } from "@/components/ui/ColorField";
import { FileInput } from "@/components/ui/FileInput";
import { Checkbox, LockBadge } from "@/components/ui/kit";
import { btn } from "@/components/ui/styles";
import { isGenericAdPlatform } from "@/features/accounts/connection-modes";
import { PLATFORMS, type PlatformId } from "@/features/accounts/platforms";
import type { Dataset } from "@/features/metrics/source";
import type { MetricId } from "@/features/metrics/definitions";
import { UnlockButton } from "@/components/ui/Paywall";
import { availableIn, canAddCustomPages, canUse, TIER_LABEL, type Tier } from "@/features/pricing/entitlements";
import { cleanPageTitle, CUSTOM_PAGE_NAME_MAX, CUSTOM_PAGES_MAX, CUSTOM_PAGES_TIER, isCustomPage, titlesFor, type PageTitles } from "@/features/templates/custom-pages";
import { composePages, FEATURES, featureFits, type FeatureId } from "@/features/templates/dashboards/composed";
import { anyDashboardTemplate, REAL_DATA_PLATFORMS, usesAccounts } from "@/features/templates/live";
import { PAGES } from "@/features/templates/pages";
import type { PageId } from "@/features/templates/types";
import { projectHref } from "@/features/workspace/nav";
import { addDashboardCustomPage, saveDashboardLayout, saveDashboardMetricPrefs, updateDashboard } from "@/server/dashboards/actions";
import { askLayout } from "@/server/dashboards/ask";
import { removeDashboardLogo, uploadDashboardLogo } from "@/server/dashboards/logo-actions";
import type { DashboardCover } from "../cover";
import { CoverSetting } from "./CoverSetting";
import { removeBrandLogo, updateWorkspace, uploadBrandLogo } from "@/server/workspace/actions";
import { DashboardBody } from "../DashboardBody";
import { pageLayout } from "../data";
import { objectiveCostGoal, objectiveCostMetricGoal, withObjectiveCostGoal, type MetricGoal } from "../goals";
import { draftBaseFrom, fieldsFromDraft, type DraftBase } from "../draft-fields";
import type { DashboardLayout, PageGrid } from "../layout/model";
import { pageName, pageOptions, visiblePages, type DashboardDetail, type SourceOption } from "../model";
import type { DashboardFields } from "../schema";
import type { SourceExtras } from "../SourcePages";
import { SettingsFields } from "../SettingsFields";
import { featuresOf, recompose } from "./draft";
import { GoalsPanel, type GoalField } from "./GoalsPanel";

export type TabId = "contas" | "paginas" | "recursos" | "metas" | "marca";
const TABS: { id: TabId; label: string }[] = [
  { id: "contas", label: "Contas" },
  { id: "paginas", label: "Páginas" },
  { id: "recursos", label: "Recursos" },
  { id: "metas", label: "Metas" },
  { id: "marca", label: "Marca e ajustes" },
];

/** `pages` traz todas as páginas, na ordem; `hiddenPages`, as que ficam fora das abas; `pageTitles`, o nome das personalizadas. */
type Draft = DraftBase & { metricGoals: MetricGoal[]; hiddenPages: PageId[]; pageTitles: PageTitles };

const draftFrom = (d: DashboardDetail): Draft => ({ ...draftBaseFrom(d), metricGoals: d.metricGoals, hiddenPages: d.hiddenPages ?? [], pageTitles: d.pageTitles ?? {} });

type CreatedPage = { id: PageId; title: string };

/** As páginas personalizadas criadas agora (já gravadas) entram no ponto de partida: não contam como mudança por salvar. */
function withCreated(d: Draft, created: readonly CreatedPage[]): Draft {
  const fresh = created.filter((c) => !d.pages.includes(c.id));
  if (!fresh.length) return d;
  return { ...d, pages: [...d.pages, ...fresh.map((c) => c.id)], pageTitles: { ...d.pageTitles, ...Object.fromEntries(fresh.map((c) => [c.id, c.title])) } };
}

/** Plataformas das contas marcadas. */
const platformsOf = (ids: readonly string[], sources: readonly SourceOption[]) => [...new Set(sources.filter((s) => ids.includes(s.id)).map((s) => s.platformId))];

const sameSet = (a: readonly string[], b: readonly string[]) => a.length === b.length && [...a].sort().join() === [...b].sort().join();

type Props = {
  dashboard: DashboardDetail;
  sources: SourceOption[];
  tier: Tier;
  pagesTier: Tier;
  whiteLabel: boolean;
  canArrange: boolean;
  /** Logo e cor da empresa (todos os planos). Trocar exige admin. */
  workspaceBrand: { color: string; logoUrl: string | null; hideVyz: boolean; canEdit: boolean };
  /** Números das contas já ligadas, para a prévia. */
  preview: { realData?: Dataset; linkedPlatforms?: PlatformId[]; sourceExtras?: SourceExtras };
  /** Logo do workspace (cliente) do dashboard: entra no lugar da logo da empresa; troca nos Ajustes dele. */
  clientLogo?: { url: string; workspace: string; href: string } | null;
  /** Só nos visuais com capa (Fachada): a imagem de fundo salva, para trocar por aqui. */
  cover?: DashboardCover;
  /** Aba aberta ao entrar (sem isso: Contas, ou Páginas nos modelos sem contas). */
  initialTab?: TabId;
  /** Campo da aba Metas que abre com o cursor (links "Defina a verba do mês", "Defina o alvo"...). */
  initialField?: GoalField;
  /** O que grava na hora (página personalizada nova, métricas e blocos do Personalizar). A bancada local troca por versões em memória. */
  actions?: Partial<{ addCustomPage: typeof addDashboardCustomPage; saveLayout: typeof saveDashboardLayout; saveMetrics: typeof saveDashboardMetricPrefs }>;
};

export function DashboardEditor({ dashboard, sources, tier, pagesTier, whiteLabel, canArrange, workspaceBrand, preview, clientLogo = null, cover, initialTab, initialField, actions }: Props) {
  const router = useRouter();
  const t = anyDashboardTemplate(dashboard.templateId);
  // páginas personalizadas criadas nesta visita ao editor: já estão gravadas
  const [created, setCreated] = useState<CreatedPage[]>([]);
  const initial = useMemo(() => withCreated(draftFrom(dashboard), created), [dashboard, created]);
  const [draft, setDraft] = useState<Draft>(initial);
  // a disposição salva: o Personalizar da prévia grava na hora, e a prévia remonta a cada troca de página
  const [layout, setLayout] = useState<DashboardLayout>(dashboard.layout);
  const [newPage, setNewPage] = useState("");
  const [pageError, setPageError] = useState<string | null>(null);
  const [addingPage, startAddPage] = useTransition();
  const [renaming, setRenaming] = useState<{ id: PageId; name: string } | null>(null);
  // a prévia abre na página recém-criada
  const [openPage, setOpenPage] = useState<PageId | undefined>(undefined);
  const [tab, setTab] = useState<TabId>(initialTab ?? (t && usesAccounts(t) ? "contas" : "paginas"));
  // o campo da aba Metas que abre com o cursor; um convite clicado na prévia ("Defina a verba do mês") troca a aba e o campo
  const [goalField, setGoalField] = useState<GoalField | undefined>(initialTab === "metas" ? initialField : undefined);
  const search = useSearchParams();
  const asked = `${search?.get("aba") ?? ""}|${search?.get("campo") ?? ""}`;
  const [seenAsk, setSeenAsk] = useState(asked);
  if (asked !== seenAsk) {
    setSeenAsk(asked);
    const campo = search?.get("campo");
    if (search?.get("aba") === "metas") {
      setTab("metas");
      setGoalField(campo === "verba" || campo === "margem" || campo === "meta" ? campo : undefined);
    }
  }
  const [color, setColor] = useState(workspaceBrand.color);
  const [logo, setLogo] = useState<string | null>(workspaceBrand.logoUrl);
  // a logo só deste dashboard (a do cliente): grava na hora, como as outras logos
  const [dashLogo, setDashLogo] = useState<string | null>(dashboard.logoUrl ?? null);
  const [dashLogoError, setDashLogoError] = useState<string | null>(null);
  const [dashLogoBusy, startDashLogo] = useTransition();
  const [brandError, setBrandError] = useState<string | null>(null);
  const [brandBusy, startBrand] = useTransition();
  const [error, setError] = useState<{ message: string; fields?: Record<string, string> } | null>(null);
  const [pending, start] = useTransition();
  const [dragging, setDragging] = useState<number | null>(null);
  const save = (patch: Partial<Draft>) => setDraft((d) => ({ ...d, ...patch }));

  const dirty = JSON.stringify(draft) !== JSON.stringify(initial) || color.toLowerCase() !== workspaceBrand.color.toLowerCase();
  // sair com mudança não salva: o navegador pergunta
  useEffect(() => {
    if (!dirty || pending) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty, pending]);

  // "Adicionar mais contas" abre a página de contas em outra guia: ao voltar para esta, a lista se atualiza
  const addingAccounts = useRef(false);
  useEffect(() => {
    const back = () => {
      if (!addingAccounts.current) return;
      addingAccounts.current = false;
      router.refresh();
    };
    window.addEventListener("focus", back);
    return () => window.removeEventListener("focus", back);
  }, [router]);

  if (!t) return <p className="text-fg-2">Template não encontrado.</p>;
  const composed = !!t.composed;
  const pickAccounts = usesAccounts(t);
  const linkable = sources.filter((s) => t.sources.includes(s.platformId) || isGenericAdPlatform(s.platformId)).filter((s) => (REAL_DATA_PLATFORMS as readonly string[]).includes(s.platformId) || isGenericAdPlatform(s.platformId));
  // no editor aparecem só as contas ligadas (ativas). A desativada que este dashboard já usa continua, para dar para tirar.
  const listed = linkable.filter((s) => s.isEnabled || initial.accountIds.includes(s.id) || draft.accountIds.includes(s.id));
  const accountsHref = dashboard.projectId ? projectHref(dashboard.projectId, "contas") : "/painel/contas";
  const moreAccounts = (label: string, className: string) => (
    <a href={accountsHref} target="_blank" rel="noopener noreferrer" onClick={() => (addingAccounts.current = true)} className={className}>
      {label} <ArrowUpRight size={14} aria-hidden />
    </a>
  );
  const platforms = platformsOf(draft.accountIds, sources);
  const features = featuresOf(draft.pages);
  const profile = t.profile;
  // uma meta de custo só: o campo do topo da aba Metas e a meta "máximo" de custo da lista andam juntos
  function setCostGoal(cents: number) {
    save({ goal: cents, metricGoals: withObjectiveCostGoal(draft.metricGoals, cents, profile) });
  }
  function setMetricGoals(metricGoals: MetricGoal[]) {
    const had = !!objectiveCostMetricGoal(draft.metricGoals, profile);
    const has = !!objectiveCostMetricGoal(metricGoals, profile);
    save({ metricGoals, ...(has ? { goal: objectiveCostGoal(0, metricGoals, profile) } : had ? { goal: 0 } : {}) });
  }

  function setAccounts(accountIds: string[]) {
    save({ accountIds, ...(composed ? { pages: recompose(t!, pagesTier, draft.pages, platformsOf(accountIds, sources), features) } : {}) });
  }
  function setFeature(id: FeatureId, on: boolean) {
    const next = on ? [...features, id] : features.filter((f) => f !== id);
    save({ pages: recompose(t!, pagesTier, draft.pages, platforms, next) });
  }
  function move(i: number, j: number) {
    if (j < 0 || j >= draft.pages.length || i === j) return;
    const next = [...draft.pages];
    const [it] = next.splice(i, 1);
    next.splice(j, 0, it);
    save({ pages: next });
  }

  // ---- ocultar e páginas personalizadas ---------------------------------------------------
  // as ocultas que ainda estão no dashboard (trocar contas pode ter tirado a página)
  const hiddenNow = draft.hiddenPages.filter((p) => draft.pages.includes(p));
  const shownPages = draft.pages.filter((p) => !hiddenNow.includes(p));
  const titleOf = (p: PageId) => pageName(p, draft.pageTitles);
  const customCount = draft.pages.filter(isCustomPage).length;
  const customOpen = canAddCustomPages(pagesTier);
  const customFull = customCount >= CUSTOM_PAGES_MAX;

  function setHidden(p: PageId, hide: boolean) {
    save({ hiddenPages: hide ? [...hiddenNow, p] : hiddenNow.filter((x) => x !== p) });
  }
  function createPage() {
    const title = cleanPageTitle(newPage);
    if (!title) return setPageError("Dê um nome à página.");
    setPageError(null);
    startAddPage(async () => {
      const r = await (actions?.addCustomPage ?? addDashboardCustomPage)(dashboard.id, title);
      if (!r.ok) return setPageError(r.error.message);
      const page = r.data;
      setCreated((c) => [...c, page]);
      setDraft((d) => (d.pages.includes(page.id) ? d : { ...d, pages: [...d.pages, page.id], pageTitles: { ...d.pageTitles, [page.id]: page.title } }));
      setNewPage("");
      setOpenPage(page.id);
    });
  }
  function removePage(p: PageId) {
    if (!window.confirm(`Apagar a página “${titleOf(p)}”? Os blocos dela se perdem quando você salvar.`)) return;
    const titles = { ...draft.pageTitles };
    delete titles[p];
    save({ pages: draft.pages.filter((x) => x !== p), hiddenPages: hiddenNow.filter((x) => x !== p), pageTitles: titles });
  }
  function confirmRename() {
    if (!renaming) return;
    const title = cleanPageTitle(renaming.name);
    if (!title) return;
    save({ pageTitles: { ...draft.pageTitles, [renaming.id]: title } });
    setRenaming(null);
  }
  // o Personalizar da prévia grava a disposição na hora: guarda aqui também, para a prévia não voltar atrás ao remontar
  const saveLayout: typeof saveDashboardLayout = async (id, page, items) => {
    const r = await (actions?.saveLayout ?? saveDashboardLayout)(id, page, items);
    if (r.ok)
      setLayout((l) => {
        const next = { ...l };
        if (items == null) delete next[page as PageId];
        else next[page as PageId] = items as PageGrid;
        return next;
      });
    return r;
  };

  // páginas que valem para as contas e os recursos (modelos novos); recursos ficam na aba deles
  const fitting = composed ? new Set<string>([...composePages(platforms, features), ...draft.pages]) : null;
  const featureIds = new Set<string>(FEATURES.map((f) => f.id));
  // o comparativo de criativos virou aba de Criativos (pelo plano): a página antiga não é mais uma escolha
  const pageChoices = pageOptions(t, pagesTier).filter((o) => (!fitting || fitting.has(o.id)) && !(composed && (featureIds.has(o.id) || o.id === "criativos-ao-vivo")));

  // KPIs que aparecem nos cards das páginas escolhidas (as metas por métrica partem deles)
  const kpis = [...new Set(draft.pages.flatMap((p) => pageLayout(t, p).kpis.map((k) => k.metric)))] as MetricId[];

  function submit() {
    setError(null);
    const fields: DashboardFields = {
      ...fieldsFromDraft(draft, { fallbackName: t!.name, pickAccounts, whiteLabel }),
      metricGoals: draft.metricGoals.filter((g) => g.value > 0),
      hiddenPages: hiddenNow,
      pageTitles: titlesFor(draft.pages, draft.pageTitles) as Record<string, string>,
    };
    start(async () => {
      if (workspaceBrand.canEdit && color.toLowerCase() !== workspaceBrand.color.toLowerCase()) {
        const b = await updateWorkspace({ brandColor: color });
        if (!b.ok) return setError(b.error);
      }
      const r = await updateDashboard(dashboard.id, fields);
      // sucesso redireciona para o dashboard; aqui só chegam os erros
      if (r && !r.ok) setError(r.error);
    });
  }

  function cancel() {
    if (dirty && !window.confirm("Sair sem salvar? As mudanças deste editor se perdem.")) return;
    router.push(`/painel/dashboards/${dashboard.id}`);
  }

  function sendLogo(file: File) {
    setBrandError(null);
    const fd = new FormData();
    fd.set("logo", file);
    startBrand(async () => {
      const r = await uploadBrandLogo(fd);
      if (r.ok) setLogo(r.data.url);
      else setBrandError(r.error.message);
    });
  }

  function sendDashLogo(file: File) {
    setDashLogoError(null);
    const fd = new FormData();
    fd.set("dashboardId", dashboard.id);
    fd.set("logo", file);
    startDashLogo(async () => {
      const r = await uploadDashboardLogo(fd);
      if (r.ok) setDashLogo(r.data.url);
      else setDashLogoError(r.error.message);
    });
  }
  function dropDashLogo() {
    setDashLogoError(null);
    startDashLogo(async () => {
      const r = await removeDashboardLogo(dashboard.id);
      if (r.ok) setDashLogo(null);
      else setDashLogoError(r.error.message);
    });
  }

  // a prévia: o rascunho desenhado com os números das contas salvas (contas trocadas mostram a amostra até salvar)
  const sameAccounts = sameSet(draft.accountIds, initial.accountIds);
  const previewColor = (whiteLabel && draft.brandColor) || color || "";
  const spec = {
    id: dashboard.id,
    templateId: dashboard.templateId,
    name: draft.name.trim() || t.name,
    client: draft.client,
    // só as páginas que aparecem: as ocultas ficam fora das abas da prévia, como no dashboard
    pages: draft.pages.length ? visiblePages(draft.pages, hiddenNow).visible : dashboard.pages,
    pageTitles: draft.pageTitles,
    settings: { ...dashboard.settings, goal: draft.goal, budget: draft.budget, margin: draft.margin ?? 0, period: draft.period, customDays: draft.customDays, attribution: draft.attribution },
    metricPrefs: dashboard.metricPrefs,
    layout,
    metricGoals: draft.metricGoals.filter((g) => g.value > 0),
    brand: { color: previewColor, logo: dashLogo ?? clientLogo?.url ?? logo ?? undefined, hideVyz: whiteLabel && (workspaceBrand.hideVyz || draft.hideVyz) },
  };

  return (
    <div className="space-y-4">
      <div className="sticky top-0 z-20 -mx-1 flex flex-wrap items-center justify-between gap-3 rounded-card border border-line bg-card/95 px-4 py-3 backdrop-blur">
        <div className="min-w-0">
          <p className="text-[12px] text-fg-2">Editando dashboard</p>
          <h1 className="title truncate text-lg">{spec.name}</h1>
        </div>
        <div className="flex items-center gap-2">
          {dirty && <span className="hidden rounded-chip bg-warning/15 px-2 py-0.5 text-[12px] sm:inline">Mudanças não salvas</span>}
          <button type="button" onClick={cancel} className={`${btn.ghost} h-10`} disabled={pending}>
            Cancelar
          </button>
          <button type="button" onClick={submit} className={btn.small} disabled={pending || shownPages.length === 0}>
            {pending ? "Salvando…" : "Salvar"}
          </button>
        </div>
      </div>

      {error && (
        <p role="alert" className="rounded-control bg-error-soft px-3 py-2 text-[13.5px] text-error-fg">
          {error.message}
          {error.fields && Object.values(error.fields).length > 0 && ` ${Object.values(error.fields).join(" ")}`}
        </p>
      )}

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_380px] lg:items-start">
        <div className="min-w-0 rounded-card border border-line bg-bg p-3 sm:p-4">
          <p className="mb-3 text-[12.5px] text-fg-2">Prévia ao vivo. No Personalizar, métricas e blocos da grade são salvos na hora; o resto só no Salvar.</p>
          <DashboardBody
            key={`${draft.period}:${draft.customDays}:${spec.pages.join()}`}
            spec={spec}
            initialPage={openPage}
            dataset={sameAccounts ? preview.realData : undefined}
            sourceExtras={sameAccounts ? preview.sourceExtras : undefined}
            linkedPlatforms={sameAccounts ? preview.linkedPlatforms : (platforms as PlatformId[])}
            customizeId={dashboard.id}
            saveMetrics={actions?.saveMetrics ?? saveDashboardMetricPrefs}
            saveLayout={saveLayout}
            askLayout={askLayout}
            canArrange={canArrange}
            creativesAccess={{ tier, upsell: true }}
          />
        </div>

        <aside className="rounded-card border border-line bg-card lg:sticky lg:top-24 lg:max-h-[calc(100dvh-7rem)] lg:overflow-hidden lg:flex lg:flex-col" aria-label="Ajustes do dashboard">
          <div role="tablist" aria-label="Seções do editor" className="flex gap-1 overflow-x-auto border-b border-line p-2">
            {TABS.map((x) => (
              <button
                key={x.id}
                type="button"
                role="tab"
                id={`tab-${x.id}`}
                aria-selected={tab === x.id}
                aria-controls={`panel-${x.id}`}
                onClick={() => setTab(x.id)}
                className={`shrink-0 rounded-control px-2.5 py-1.5 text-[13px] whitespace-nowrap outline-none focus-visible:ring-2 focus-visible:ring-accent ${tab === x.id ? "bg-accent-soft font-semibold text-fg" : "text-fg-2 hover:text-fg"}`}
              >
                {x.label}
                {x.id === "metas" && draft.metricGoals.length > 0 && <span className="ml-1 tnum text-fg-2">{draft.metricGoals.length}</span>}
              </button>
            ))}
          </div>
          <div role="tabpanel" id={`panel-${tab}`} aria-labelledby={`tab-${tab}`} className="min-h-0 flex-1 overflow-y-auto p-4">
            {tab === "contas" && (
              <Panel title="Contas" text={pickAccounts ? "Os números das contas marcadas são somados. Trocar as contas monta as páginas de novo." : "Este modelo usa dados de exemplo e não lê contas."}>
                {pickAccounts && (listed.length === 0 ? (
                  <div className="space-y-2 rounded-control border border-dashed border-line p-3 text-[13.5px]">
                    <p className="text-fg-2">Nenhuma conta conectada ainda.</p>
                    {moreAccounts("Conectar em Contas", btn.small)}
                  </div>
                ) : (
                  <div className="space-y-4">
                    {[...new Set(listed.map((s) => s.platformId))].map((pid) => (
                      <section key={pid} className="space-y-2">
                        <h3 className="flex items-center gap-2 text-[13px] font-semibold">
                          <PlatformIcon id={pid} size={22} />
                          {PLATFORMS[pid].name}
                          <span className="font-normal text-fg-2 tnum">{listed.filter((s) => s.platformId === pid && draft.accountIds.includes(s.id)).length || ""}</span>
                        </h3>
                        <ul className="space-y-1.5">
                          {listed
                            .filter((s) => s.platformId === pid)
                            .map((a) => {
                              return (
                                <li key={a.id} className="rounded-control border border-line bg-bg p-2.5">
                                  <Checkbox
                                    label={<span className="font-medium">{a.name}</span>}
                                    hint={[a.businessName, a.isEnabled ? (a.lastSyncedAt ? "ativa" : "ativa · importando") : "desativada · os dados já importados continuam"].filter(Boolean).join(" · ")}
                                    checked={draft.accountIds.includes(a.id)}
                                    onChange={(on) => setAccounts(on ? [...draft.accountIds, a.id] : draft.accountIds.filter((x) => x !== a.id))}
                                  />
                                </li>
                              );
                            })}
                        </ul>
                      </section>
                    ))}
                    {draft.accountIds.length === 0 && <p className="text-[12.5px] text-fg-2">Sem conta marcada, o dashboard mostra dados de exemplo.</p>}
                    <p className="border-t border-line pt-3 text-[13px] text-fg-2">
                      Falta alguma conta? {moreAccounts("Adicionar mais contas", "inline-flex items-center gap-1 font-semibold text-accent underline-offset-4 hover:underline")}
                    </p>
                  </div>
                ))}
              </Panel>
            )}

            {tab === "paginas" && (
              <Panel
                title="Páginas"
                text={`${composed ? "Só as páginas das plataformas ligadas. " : ""}Arraste ou use as setas para mudar a ordem das abas. O olho oculta a página: ela sai das abas, do link e do PDF, e continua aqui para você mostrar de novo.`}
              >
                <ol className="space-y-1.5">
                  {draft.pages.map((p, i) => {
                    const hidden = hiddenNow.includes(p);
                    const custom = isCustomPage(p);
                    const name = titleOf(p);
                    // a última página visível não se oculta: o dashboard precisa de uma aba
                    const lastShown = !hidden && shownPages.length === 1;
                    return (
                      <li
                        key={p}
                        draggable={renaming?.id !== p}
                        data-page-row={p}
                        data-page-hidden={hidden ? "" : undefined}
                        onDragStart={() => setDragging(i)}
                        onDragOver={(e) => e.preventDefault()}
                        onDrop={() => {
                          if (dragging !== null) move(dragging, i);
                          setDragging(null);
                        }}
                        className={`rounded-control border border-line p-2 text-[13.5px] ${hidden ? "border-dashed bg-transparent" : "bg-bg"}`}
                      >
                        <div className="flex items-center gap-2">
                          <GripVertical size={15} aria-hidden className="shrink-0 cursor-grab text-fg-2" />
                          {/* o número é o lugar da aba no dashboard; a oculta não tem lugar */}
                          <span className="flex w-5 shrink-0 justify-center text-fg-2 tnum">{hidden ? <EyeOff size={13} aria-hidden /> : shownPages.indexOf(p) + 1}</span>
                          <span className="flex min-w-0 flex-1 items-center gap-1.5">
                            <span className={`min-w-0 truncate font-medium ${hidden ? "text-fg-2" : ""}`}>{name}</span>
                            {hidden && <span className="shrink-0 rounded-chip border border-line px-1.5 py-px text-[11px] text-fg-2">Oculta</span>}
                          </span>
                          <IconButton label={`Subir ${name}`} onClick={() => move(i, i - 1)} disabled={i === 0}>
                            <ArrowDown size={14} aria-hidden className="rotate-180" />
                          </IconButton>
                          <IconButton label={`Descer ${name}`} onClick={() => move(i, i + 1)} disabled={i === draft.pages.length - 1}>
                            <ArrowDown size={14} aria-hidden />
                          </IconButton>
                          <IconButton
                            label={hidden ? `Mostrar ${name}` : `Ocultar ${name}`}
                            title={hidden ? "Mostrar no dashboard" : lastShown ? "O dashboard precisa de pelo menos uma página visível" : "Ocultar do dashboard"}
                            pressed={hidden}
                            onClick={() => setHidden(p, !hidden)}
                            disabled={lastShown}
                          >
                            {hidden ? <EyeOff size={14} aria-hidden /> : <Eye size={14} aria-hidden />}
                          </IconButton>
                        </div>
                        {custom &&
                          (renaming?.id === p ? (
                            <form
                              className="mt-2 flex items-center gap-1.5 pl-[51px]"
                              onSubmit={(e) => {
                                e.preventDefault();
                                confirmRename();
                              }}
                            >
                              <input
                                autoFocus
                                aria-label={`Novo nome de ${name}`}
                                value={renaming.name}
                                maxLength={CUSTOM_PAGE_NAME_MAX}
                                onChange={(e) => setRenaming({ id: p, name: e.target.value })}
                                onKeyDown={(e) => e.key === "Escape" && setRenaming(null)}
                                className="h-8 min-w-0 flex-1 rounded-control border border-line bg-card px-2 text-[13px] outline-none focus-visible:ring-2 focus-visible:ring-accent"
                              />
                              <button type="submit" disabled={!cleanPageTitle(renaming.name)} className="h-8 shrink-0 rounded-control bg-accent px-2.5 text-[12.5px] font-semibold text-on-accent disabled:opacity-50">
                                Ok
                              </button>
                              <button type="button" onClick={() => setRenaming(null)} className="h-8 shrink-0 rounded-control px-2 text-[12.5px] text-fg-2 hover:text-fg">
                                Cancelar
                              </button>
                            </form>
                          ) : (
                            <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 pl-[51px] text-[12px] text-fg-2">
                              <span>Página personalizada</span>
                              <button type="button" onClick={() => setRenaming({ id: p, name })} className="inline-flex items-center gap-1 font-medium text-fg underline-offset-2 hover:underline">
                                <Pencil size={11} aria-hidden /> Renomear
                              </button>
                              <button type="button" onClick={() => removePage(p)} className="inline-flex items-center gap-1 font-medium text-fg underline-offset-2 hover:text-error-fg hover:underline">
                                <Trash2 size={11} aria-hidden /> Apagar
                              </button>
                            </div>
                          ))}
                      </li>
                    );
                  })}
                </ol>
                {shownPages.length === 0 && (
                  <p role="alert" className="mt-2 text-[12.5px] text-error-fg">
                    Deixe pelo menos uma página visível para salvar.
                  </p>
                )}
                {pageChoices.some((o) => !draft.pages.includes(o.id)) && (
                  <div className="mt-4 space-y-1.5">
                    <h3 className="text-[13px] font-semibold">Adicionar página</h3>
                    {pageChoices
                      .filter((o) => !draft.pages.includes(o.id))
                      .map((o) => (
                        <div key={o.id} className={`rounded-control border border-line bg-bg p-2.5 ${o.locked ? "opacity-70" : ""}`}>
                          <Checkbox
                            label={
                              <span className="flex flex-wrap items-center gap-2">
                                <span className="font-medium">{PAGES[o.id].name}</span>
                                {o.locked && <LockBadge label={availableIn(o.tier)} />}
                              </span>
                            }
                            hint={PAGES[o.id].description}
                            checked={false}
                            disabled={o.locked}
                            onChange={() => save({ pages: [...draft.pages, o.id] })}
                          />
                        </div>
                      ))}
                  </div>
                )}

                {/* página personalizada: em branco, com o nome que a pessoa der (Avançado e Personalizado) */}
                <section className="mt-5 space-y-2 border-t border-line pt-4" aria-labelledby="h-pagina-personalizada" data-custom-pages={customOpen ? "open" : "locked"}>
                  <h3 id="h-pagina-personalizada" className="flex flex-wrap items-center gap-2 text-[13px] font-semibold">
                    Página personalizada
                    {customOpen ? (
                      <span className="font-normal text-fg-2 tnum">
                        {customCount} de {CUSTOM_PAGES_MAX}
                      </span>
                    ) : (
                      <LockBadge label={availableIn(CUSTOM_PAGES_TIER)} />
                    )}
                  </h3>
                  <p className="text-[12.5px] text-fg-2">Uma página em branco, com o nome que você der. Você escolhe os gráficos e os números que entram nela.</p>
                  <form
                    className="flex items-center gap-1.5"
                    onSubmit={(e) => {
                      e.preventDefault();
                      if (customOpen && !customFull) createPage();
                    }}
                  >
                    <input
                      aria-label="Nome da página personalizada"
                      placeholder="Nome da página"
                      value={newPage}
                      maxLength={CUSTOM_PAGE_NAME_MAX}
                      disabled={!customOpen || customFull || addingPage}
                      onChange={(e) => setNewPage(e.target.value)}
                      className="h-9 min-w-0 flex-1 rounded-control border border-line bg-bg px-2.5 text-[13.5px] outline-none placeholder:text-fg-2 focus-visible:ring-2 focus-visible:ring-accent disabled:opacity-60"
                    />
                    <button type="submit" disabled={!customOpen || customFull || addingPage || !cleanPageTitle(newPage)} className={`${btn.small} shrink-0 gap-1.5 px-3`}>
                      {customOpen ? <Plus size={15} aria-hidden /> : <Lock size={14} aria-hidden />}
                      {addingPage ? "Criando…" : "Criar página"}
                    </button>
                  </form>
                  {pageError && (
                    <p role="alert" className="text-[12.5px] text-error-fg">
                      {pageError}
                    </p>
                  )}
                  {customOpen ? (
                    <p className="text-[12.5px] text-fg-2">
                      {customFull
                        ? `Este dashboard já tem ${CUSTOM_PAGES_MAX} páginas personalizadas.`
                        : "A página é criada na hora e abre na prévia. Para montar, use o Personalizar e depois Adicionar gráfico."}
                    </p>
                  ) : (
                    <div className="space-y-2">
                      <p className="text-[12.5px] text-fg-2">Criar páginas personalizadas é do plano {TIER_LABEL[CUSTOM_PAGES_TIER]}. Ocultar páginas vale no seu plano.</p>
                      <UnlockButton required={CUSTOM_PAGES_TIER} current={tier} feature="Página personalizada" />
                    </div>
                  )}
                </section>
              </Panel>
            )}

            {tab === "recursos" && (
              <Panel title="Recursos" text={composed ? "Cada recurso vira uma aba do dashboard." : "Os recursos entram nos modelos novos (visual e objetivo)."}>
                {composed && (
                  <ul className="space-y-1.5">
                    {FEATURES.map((f) => {
                      const locked = !canUse(pagesTier, f.tier);
                      const fits = featureFits(f, platforms);
                      const on = features.includes(f.id);
                      return (
                        <li key={f.id} className={`rounded-control border border-line bg-bg p-2.5 ${locked || !fits ? "opacity-70" : ""}`}>
                          <Checkbox
                            label={
                              <span className="flex flex-wrap items-center gap-2">
                                <span className="font-medium">{f.label}</span>
                                {locked ? <LockBadge label={availableIn(f.tier)} /> : <span className="rounded-chip border border-line px-2 py-0.5 text-[11px] text-fg-2">{TIER_LABEL[f.tier]}</span>}
                              </span>
                            }
                            hint={!fits && f.needs ? `${f.hint} Precisa de uma conta ${f.needs.map((p) => PLATFORMS[p as PlatformId].name).join(" ou ")}.` : f.hint}
                            checked={on}
                            disabled={(locked || !fits) && !on}
                            onChange={(v) => setFeature(f.id, v)}
                          />
                        </li>
                      );
                    })}
                  </ul>
                )}
                {composed && FEATURES.some((f) => !canUse(pagesTier, f.tier)) && (
                  <p className="mt-3 text-[12.5px] text-fg-2">
                    Recursos com cadeado são de um plano acima do {TIER_LABEL[tier]}.{" "}
                    <Link href="/painel/plano" className="text-accent underline-offset-2 hover:underline">
                      Ver planos
                    </Link>
                  </p>
                )}
              </Panel>
            )}

            {tab === "metas" && (
              <Panel title="Metas" text="A meta de custo, a verba do mês e a margem; e uma meta para qualquer métrica dos cards. O card mostra se está no alvo.">
                <GoalsPanel
                  goals={draft.metricGoals}
                  onGoals={setMetricGoals}
                  kpis={kpis}
                  profile={profile}
                  costGoal={draft.goal}
                  onCostGoal={setCostGoal}
                  budget={draft.budget}
                  onBudget={(budget) => save({ budget })}
                  margin={draft.margin}
                  onMargin={(margin) => save({ margin })}
                  focus={goalField}
                />
              </Panel>
            )}

            {tab === "marca" && (
              <div className="space-y-6">
                <Panel title="Ajustes">
                  <div className="space-y-3">
                    <SettingsFields draft={draft} save={save} placeholderName={t.name} errors={error?.fields} withoutTargets />
                    <p className="text-[12.5px] text-fg-2">
                      Verba mensal, margem e a meta de custo ficam na aba{" "}
                      <button type="button" className="text-accent underline-offset-2 hover:underline" onClick={() => setTab("metas")}>
                        Metas
                      </button>
                      .
                    </p>
                  </div>
                </Panel>

                {cover && (
                  <Panel title="Imagem de fundo" text="A imagem que aparece na capa deste visual, atrás dos blocos. Troque pela foto ou pelo recorte do seu cliente.">
                    <CoverSetting dashboardId={dashboard.id} initial={cover} />
                  </Panel>
                )}

                <Panel title="Logo deste dashboard" text="Ponha a logo do seu cliente. Ela aparece no topo deste dashboard, no link que você compartilha e no PDF. Vale em todos os planos.">
                  <div className="space-y-2">
                    <div className="flex items-center gap-3">
                      <div className="flex size-16 shrink-0 items-center justify-center overflow-hidden rounded-card border border-dashed border-line bg-bg">
                        {dashLogo ? (
                          // eslint-disable-next-line @next/next/no-img-element -- logo do dashboard (Storage público), tamanho livre
                          <img src={dashLogo} alt="Logo deste dashboard" className="max-h-12 max-w-12 object-contain" />
                        ) : (
                          <span className="px-1 text-center text-[11px] leading-tight text-fg-2">logo do cliente</span>
                        )}
                      </div>
                      <div className="min-w-0 space-y-1">
                        <FileInput label="Logo (PNG, JPG ou WebP)" accept="image/png,image/jpeg,image/webp" onFile={sendDashLogo} compact />
                        {dashLogo && (
                          <button type="button" disabled={dashLogoBusy} className="text-[12.5px] text-fg-2 underline-offset-2 hover:underline" onClick={dropDashLogo}>
                            Tirar logo
                          </button>
                        )}
                      </div>
                    </div>
                    {dashLogoBusy && <p className="text-[12.5px] text-fg-2">Enviando…</p>}
                    {dashLogoError && <p className="text-[12.5px] text-error-fg">{dashLogoError}</p>}
                    {!dashLogo && <p className="text-[12.5px] text-fg-2">Sem ela, o dashboard usa a logo {clientLogo ? `de ${clientLogo.workspace}` : "da empresa"}.</p>}
                  </div>
                </Panel>

                <Panel title="Marca" text="A logo e a cor da empresa vestem este dashboard e os próximos.">
                  <div className="space-y-3">
                    <div className="flex items-center gap-3">
                      <div className="flex size-16 shrink-0 items-center justify-center overflow-hidden rounded-card border border-dashed border-line bg-bg" style={{ outline: `3px solid ${color}`, outlineOffset: 2 }}>
                        {logo ? (
                          // eslint-disable-next-line @next/next/no-img-element -- logo do próprio workspace
                          <img src={logo} alt="Logo da empresa" className="max-h-12 max-w-12 object-contain" />
                        ) : (
                          <span className="text-[11px] text-fg-2">sua logo</span>
                        )}
                      </div>
                      {workspaceBrand.canEdit ? (
                        <div className="min-w-0 space-y-1">
                          <FileInput label="Logo (PNG, JPG ou WebP)" accept="image/png,image/jpeg,image/webp" onFile={sendLogo} compact />
                          {logo && (
                            <button type="button" disabled={brandBusy} className="text-[12.5px] text-fg-2 underline-offset-2 hover:underline" onClick={() => startBrand(async () => { const r = await removeBrandLogo(); if (r.ok) setLogo(null); else setBrandError(r.error.message); })}>
                              Tirar logo
                            </button>
                          )}
                        </div>
                      ) : (
                        <p className="text-[12.5px] text-fg-2">Só quem administra a organização troca a logo e a cor.</p>
                      )}
                    </div>
                    {clientLogo && !dashLogo && (
                      <p className="text-[12.5px] text-fg-2">
                        Este dashboard usa a logo de {clientLogo.workspace}.{" "}
                        <Link href={clientLogo.href} className="font-medium text-accent underline-offset-4 hover:underline">
                          Trocar nos Ajustes do workspace
                        </Link>
                      </p>
                    )}
                    {brandBusy && <p className="text-[12.5px] text-fg-2">Enviando…</p>}
                    {brandError && <p className="text-[12.5px] text-error-fg">{brandError}</p>}
                    {workspaceBrand.canEdit && <ColorField label="Cor da empresa" value={color} onChange={setColor} />}
                    <div className="space-y-2 border-t border-line pt-3">
                      <p className="flex items-center gap-2 text-[13px] font-semibold">
                        Cor própria deste dashboard {!whiteLabel && <LockBadge label="Disponível nos planos pagos" />}
                      </p>
                      {whiteLabel ? (
                        <>
                          <ColorField label="Cor do dashboard" value={draft.brandColor ?? (color || "#4B5320")} onChange={(brandColor) => save({ brandColor })} />
                          <Checkbox label="Ocultar a marca VYZ (dashboard, link e PDF)" checked={draft.hideVyz} onChange={(hideVyz) => save({ hideVyz })} />
                          {draft.brandColor && (
                            <button type="button" className={`${btn.ghost} h-8 px-2 text-[13px]`} onClick={() => save({ brandColor: null })}>
                              Usar a cor da empresa
                            </button>
                          )}
                        </>
                      ) : (
                        <p className="text-[12.5px] text-fg-2">Uma cor só para este dashboard e a opção de tirar a marca VYZ estão em todos os planos pagos.</p>
                      )}
                    </div>
                  </div>
                </Panel>
              </div>
            )}
          </div>
        </aside>
      </div>
    </div>
  );
}

function Panel({ title, text, children }: { title: string; text?: string; children: ReactNode }) {
  return (
    <section>
      <h2 className="title text-[15px]">{title}</h2>
      {text && <p className="mt-1 mb-3 text-[12.5px] text-fg-2">{text}</p>}
      {!text && <div className="mb-3" />}
      {children}
    </section>
  );
}

function IconButton({ label, title, pressed, onClick, disabled, children }: { label: string; title?: string; /** Botão de liga e desliga (ocultar página). */ pressed?: boolean; onClick: () => void; disabled?: boolean; children: ReactNode }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={title}
      aria-pressed={pressed}
      onClick={onClick}
      disabled={disabled}
      className={`inline-flex size-7 shrink-0 items-center justify-center rounded-control border border-line outline-none focus-visible:ring-2 focus-visible:ring-accent disabled:opacity-30 ${pressed ? "bg-accent-soft text-fg" : ""}`}
    >
      {children}
    </button>
  );
}
