"use client";

// Prévia de cada cartão da lista de dashboards: a miniatura (os números reais do próprio
// dashboard, pedidos só quando o cartão aparece na tela) e o popup grande ao parar o mouse em
// cima. Dashboard com conta ligada nunca mostra exemplo: enquanto os números reais não chegam
// (ou se não há o que mostrar), quem chama mantém a faixa neutra.

import { Component, createContext, useContext, useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode, type RefObject } from "react";
import { createPortal } from "react-dom";
import { Badge } from "@/components/ui/kit";
import { usePortalContainer } from "@/components/ui/portal";
import { ScaledPreview } from "@/components/ui/ScaledPreview";
import { periodDays, PERIODS } from "@/features/workspace/types";
import type { Brand } from "@/features/workspace/workspace";
import { loadDashboardPreviews } from "@/server/dashboards/preview";
import { datasetFor } from "../data";
import type { DashboardListItem } from "../model";
import { canPreview, DashboardPreview, thumbWidth, type PreviewNumbers } from "./DashboardPreview";
import { createHoverIntent, type HoverIntent } from "./hover";
import { createPreviewLoader, type PreviewLoader, type PreviewState } from "./loader";
import { PREVIEW_BATCH, previewSource, type DashboardPreviewData, type PreviewSource } from "./model";
import { canHover, placePreview, PREVIEW_POPUP, type Placement } from "./position";

/** Busca as prévias de alguns dashboards: por id, os dados ou null (nada a mostrar). */
export type LoadPreviews = (ids: string[]) => Promise<Record<string, DashboardPreviewData | null>>;
export type CardPreviewLoader = PreviewLoader<DashboardPreviewData>;

const fromServer: LoadPreviews = async (ids) => {
  const res = await loadDashboardPreviews(ids);
  if (!res.ok) throw new Error(res.error.code);
  return res.data;
};

// uma fila (e o que já chegou) por origem dos dados: vale enquanto a página estiver aberta,
// inclusive ao ir para um dashboard e voltar para a lista
const loaders = new WeakMap<LoadPreviews, CardPreviewLoader>();

export function previewLoader(load: LoadPreviews = fromServer): CardPreviewLoader {
  let loader = loaders.get(load);
  if (!loader) {
    loader = createPreviewLoader<DashboardPreviewData>({ fetchBatch: load, batchSize: PREVIEW_BATCH, concurrency: 1 });
    loaders.set(load, loader);
  }
  return loader;
}

/** A chave do que fica guardado: editar o dashboard (visual, abas, contas) pede a prévia de novo. */
const keyOf = (d: Pick<DashboardListItem, "id" | "updatedAt">) => `${d.id}:${d.updatedAt}`;

/**
 * Prévias que o servidor já leu antes de mandar a lista, por chave `${id}:${updatedAt}` (null: não há
 * o que mostrar). O cartão desenha com elas desde o primeiro quadro, no servidor e na hidratação.
 */
export type InitialPreviews = Record<string, DashboardPreviewData | null>;
const InitialPreviewsContext = createContext<InitialPreviews | undefined>(undefined);
export const InitialPreviewsProvider = InitialPreviewsContext.Provider;

/**
 * Guarda no navegador as prévias pré-carregadas, para o cartão não pedir de novo ao aparecer.
 * Só no navegador: no servidor a fila é a mesma para todos os pedidos e guardaria dados de uma
 * organização para outra (lá o cartão lê as prévias direto do contexto).
 */
export function seedPreviews(loader: CardPreviewLoader, initial: InitialPreviews | undefined) {
  if (typeof window !== "undefined" && initial) loader.seed(initial);
}

const IDLE: PreviewState<DashboardPreviewData> = { status: "idle" };

// ---- quem está na tela ---------------------------------------------------------------------

let observer: IntersectionObserver | null = null;
const watched = new WeakMap<Element, (visible: boolean) => void>();

/** Um observador para a lista toda: avisa quando o cartão entra ou sai da tela (com folga de meia tela). */
function watchVisible(el: Element, onChange: (visible: boolean) => void): () => void {
  if (typeof IntersectionObserver === "undefined") {
    onChange(true);
    return () => {};
  }
  observer ??= new IntersectionObserver((entries) => entries.forEach((e) => watched.get(e.target)?.(e.isIntersecting)), { rootMargin: "300px 0px" });
  watched.set(el, onChange);
  observer.observe(el);
  return () => {
    watched.delete(el);
    observer?.unobserve(el);
  };
}

// ---- o cartão ------------------------------------------------------------------------------

type Card = Pick<DashboardListItem, "id" | "templateId" | "name" | "client" | "pages" | "settings" | "live" | "sources" | "updatedAt">;

export type CardPreview = {
  /** De onde vêm os números deste cartão. */
  source: PreviewSource;
  /** Os números reais já carregados (e desenháveis). null: ainda não chegaram, ou não há o que mostrar. */
  real: PreviewNumbers | null;
  /** Carregando os números reais. */
  loading: boolean;
  /**
   * Ainda esperando os números reais (na fila ou carregando): o cartão mostra um esqueleto no
   * lugar da miniatura. Falso quando já chegaram, quando não há o que mostrar ou quando falhou.
   */
  pending: boolean;
  /** Os números vieram pré-carregados do servidor: a miniatura entra sem animação de aparecimento. */
  preloaded: boolean;
  /** Pede os números reais na frente da fila (o mouse parou em cima). */
  hurry: () => void;
};

/**
 * A prévia de um cartão. Com conta ligada: pede os números reais quando o cartão (ref) aparece
 * na tela e desiste se ele sair antes de o pedido sair. Sem conta, a amostra do modelo (quem
 * desenha gera na hora, sem pedido nenhum).
 */
export function useCardPreview(d: Card, loader: CardPreviewLoader, ref: RefObject<Element | null>): CardPreview {
  const source = previewSource(d);
  const key = keyOf(d);
  const initial = useContext(InitialPreviewsContext);
  const hasInitial = source === "real" && !!initial && Object.prototype.hasOwnProperty.call(initial, key);
  // a mesma referência enquanto a prévia pré-carregada não muda (exigência do useSyncExternalStore)
  const seeded = useMemo<PreviewState<DashboardPreviewData>>(() => {
    if (!hasInitial) return IDLE;
    const data = initial![key];
    return data == null ? { status: "empty" } : { status: "ready", data };
  }, [hasInitial, initial, key]);
  const current = () => {
    if (source !== "real") return IDLE;
    const s = loader.state(key);
    // antes de a fila do navegador saber desta chave, vale o que veio do servidor
    return s.status === "idle" ? seeded : s;
  };
  const state = useSyncExternalStore(loader.subscribe, current, current);
  useEffect(() => {
    const el = ref.current;
    if (source !== "real" || !el) return;
    const stop = watchVisible(el, (visible) => (visible ? loader.want(key, d.id) : loader.unwant(key)));
    return () => {
      stop();
      loader.unwant(key);
    };
  }, [d.id, key, loader, ref, source]);
  const real = useMemo<PreviewNumbers | null>(() => (source === "real" && state.status === "ready" ? { real: true, ...state.data } : null), [source, state]);
  return {
    source,
    real: real && canPreview(d, real.real ? real.sourceExtras : undefined) ? real : null,
    loading: source === "real" && state.status === "loading",
    pending: source === "real" && (state.status === "idle" || state.status === "loading"),
    preloaded: hasInitial && initial![key] != null,
    hurry: () => {
      if (source === "real") loader.want(key, d.id, true);
    },
  };
}

/** Se o desenho da prévia quebrar com algum dado inesperado, o cartão fica com o que tinha (a lista não cai). */
class PreviewBoundary extends Component<{ fallback: ReactNode; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch(error: unknown) {
    console.warn("[vyz] a prévia do dashboard não desenhou", error instanceof Error ? error.message : error);
  }
  render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}

/** Miniatura do cartão com os números reais do dashboard. fallback: o que fica se o desenho falhar. */
export function RealThumb({ d, numbers, fallback, animate = true }: { d: Card; numbers: PreviewNumbers; fallback: ReactNode; /** Aparecer aos poucos (quando chega depois do cartão). */ animate?: boolean }) {
  return (
    <PreviewBoundary fallback={fallback}>
      <div className="relative" data-preview-thumb>
        <ScaledPreview height={150} width={thumbWidth(d)} className={animate ? "motion-safe:animate-[fade-in_200ms_var(--ease)_both]" : ""}>
          <DashboardPreview d={d} numbers={numbers} mode="thumb" />
        </ScaledPreview>
        <span className="absolute bottom-2 left-2">
          <Badge tone="neutral" className="bg-card ring-1 ring-line">
            Dados reais
          </Badge>
        </span>
      </div>
    </PreviewBoundary>
  );
}

// ---- o popup -------------------------------------------------------------------------------

/**
 * Liga o popup ao cartão: abre quando o mouse para em cima do link (não abre com toque, com o
 * foco do teclado nem em tela de celular) e fecha ao sair, ao clicar, ao rolar ou ao teclar.
 */
export function useHoverPreview(anchor: RefObject<Element | null>, preview: CardPreview) {
  const [placement, setPlacement] = useState<Placement | null>(null);
  const hurry = useRef(preview.hurry);
  useEffect(() => {
    hurry.current = preview.hurry;
  });
  const intent = useRef<HoverIntent | null>(null);
  useEffect(() => {
    const created = createHoverIntent({
      onOpen: () => {
        const el = anchor.current;
        if (!el || !canHover()) return false;
        const place = placePreview(el.getBoundingClientRect(), { width: window.innerWidth, height: window.innerHeight });
        if (!place) return false;
        hurry.current();
        setPlacement(place);
      },
      onClose: () => setPlacement(null),
    });
    intent.current = created;
    return () => {
      created.dismiss();
      intent.current = null;
    };
  }, [anchor]);
  const open = placement !== null;
  useEffect(() => {
    if (!open) return;
    const close = () => intent.current?.dismiss();
    // a posição foi medida ao abrir: se a tela andar ou mudar de tamanho, some
    window.addEventListener("scroll", close, { capture: true, passive: true });
    window.addEventListener("resize", close);
    window.addEventListener("keydown", close, true);
    return () => {
      window.removeEventListener("scroll", close, { capture: true });
      window.removeEventListener("resize", close);
      window.removeEventListener("keydown", close, true);
    };
  }, [open]);
  return {
    placement,
    /** No link do cartão. */
    handlers: {
      onPointerEnter: (e: { pointerType: string }) => intent.current?.enter(e.pointerType),
      onPointerLeave: () => intent.current?.leave(),
      onPointerDown: () => intent.current?.dismiss(),
    },
  };
}

/** A tela do dashboard em 16:9, desenhada no tamanho de um monitor e reduzida para caber no popup. */
function PreviewScreen({ width, height, children }: { width: number; height: number; children: ReactNode }) {
  const { designWidth, designHeight } = PREVIEW_POPUP;
  return (
    <div className="relative overflow-hidden bg-bg" style={{ width, height }}>
      {/* a caixa que "rola" é a referência do encaixe (useFitHeight): os blocos se dividem na altura dela e nada rola de verdade */}
      <div
        inert
        data-preview-screen
        className="absolute top-0 left-0 origin-top-left overflow-x-hidden overflow-y-auto select-none [scrollbar-width:none] [&_*]:[scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        style={{ width: designWidth, height: designHeight, transform: `scale(${width / designWidth})` }}
      >
        {children}
      </div>
    </div>
  );
}

/** O popup com a amostra do modelo (dashboard sem conta ligada): os números de exemplo, com o selo. */
function SampleScreen({ d, brand }: { d: Card; brand?: Brand }) {
  const { templateId, name, client, settings } = d;
  const numbers = useMemo<PreviewNumbers>(() => ({ real: false, dataset: datasetFor({ templateId, name, client, settings }, periodDays(settings)), brand }), [brand, client, name, settings, templateId]);
  return <DashboardPreview d={d} numbers={numbers} mode="screen" />;
}

export function PreviewPopup({ d, preview, placement, sampleBrand }: { d: Card; preview: CardPreview; placement: Placement | null; /** A marca do workspace, para o popup da amostra. */ sampleBrand?: Brand }) {
  const container = usePortalContainer();
  if (!placement || typeof document === "undefined") return null;
  const { source, real, loading } = preview;
  // nada a mostrar (dashboard "ao vivo" antigo, sem dado sincronizado, falha, aba sem prévia): o popup não abre vazio
  if (source === "neutral" || (source === "real" && !real && !loading) || (source === "sample" && !canPreview(d))) return null;
  const period = PERIODS.find((p) => p.value === d.settings.period)?.label ?? "";
  const failed = <PopupNote>Não deu para desenhar a prévia deste dashboard.</PopupNote>;
  return createPortal(
    <div
      aria-hidden
      data-preview-popup
      data-state="open"
      data-side={placement.side}
      className="pop pointer-events-none fixed z-[70] overflow-hidden rounded-card border border-line bg-card text-fg shadow-pop"
      style={{ left: placement.left, top: placement.top, width: placement.width, height: placement.height }}
    >
      <PreviewScreen width={placement.width} height={placement.screen}>
        <PreviewBoundary fallback={failed}>
          {source === "sample" ? <SampleScreen d={d} brand={sampleBrand} /> : real ? <DashboardPreview d={d} numbers={real} mode="screen" /> : <PopupNote>Carregando a prévia…</PopupNote>}
        </PreviewBoundary>
      </PreviewScreen>
      <div className="flex items-center gap-2 border-t border-line px-3 text-[12.5px]" style={{ height: PREVIEW_POPUP.caption }}>
        <span className="min-w-0 truncate font-semibold">{d.name}</span>
        {(source === "sample" || real) && <Badge tone="neutral">{source === "sample" ? "Amostra · dados fictícios" : "Dados reais"}</Badge>}
        <span className="ml-auto shrink-0 text-fg-2">{period}</span>
      </div>
    </div>,
    container ?? document.body,
  );
}

function PopupNote({ children }: { children: ReactNode }) {
  return <p className="grid h-full place-items-center text-[20px] text-fg-2">{children}</p>;
}
