// Fila das prévias da lista de dashboards. Só entra na fila o cartão que está na tela (ou
// sob o mouse, que passa na frente). Os pedidos saem em lotes pequenos e um de cada vez: as
// Server Actions do Next já saem do navegador uma por vez, então um lote esperando não pode
// segurar o "Apagar" ou o "Duplicar" que a pessoa clicar. O que chegou fica guardado enquanto
// a página estiver aberta (com validade), e cada dashboard é pedido uma vez só.

export type PreviewState<T> =
  | { status: "idle" }
  | { status: "loading" }
  | { status: "ready"; data: T }
  /** O servidor respondeu que não há o que mostrar (sem dado sincronizado, aba sem prévia). */
  | { status: "empty" }
  | { status: "error" };

export type PreviewLoader<T> = {
  /** O estado de uma chave (a mesma referência enquanto nada mudar: serve ao useSyncExternalStore). */
  state: (key: string) => PreviewState<T>;
  /** Pede a prévia. urgent: o mouse está em cima, vai no próximo lote. Repetir não duplica o pedido. */
  want: (key: string, id: string, urgent?: boolean) => void;
  /** O cartão saiu da tela antes de o pedido sair: desiste (o que já foi pedido chega e fica guardado). */
  unwant: (key: string) => void;
  subscribe: (listener: () => void) => () => void;
  /** Guarda prévias que já vieram prontas (pré-carregadas pelo servidor), sem pedir de novo. */
  seed: (entries: Record<string, T | null>) => void;
};

type Options<T> = {
  /** Um pedido para vários dashboards: devolve, por id, os dados ou null (nada a mostrar). */
  fetchBatch: (ids: string[]) => Promise<Record<string, T | null>>;
  batchSize?: number;
  /** Pedidos ao mesmo tempo. */
  concurrency?: number;
  /** Validade do que chegou (os números mudam quando as contas sincronizam). */
  ttlMs?: number;
  /** Tentativas por chave quando o pedido falha (a segunda só sai num novo pedido: voltar à tela ou passar o mouse). */
  maxAttempts?: number;
  now?: () => number;
  /** Agenda a saída do lote (padrão: o fim do turno, para juntar os cartões que apareceram juntos). */
  defer?: (run: () => void) => void;
};

const IDLE = { status: "idle" } as const;
const LOADING = { status: "loading" } as const;
const EMPTY = { status: "empty" } as const;
const ERROR = { status: "error" } as const;

type Entry<T> = { state: PreviewState<T>; at: number; attempts: number };

export function createPreviewLoader<T>({ fetchBatch, batchSize = 4, concurrency = 1, ttlMs = 5 * 60_000, maxAttempts = 2, now = Date.now, defer = queueMicrotask }: Options<T>): PreviewLoader<T> {
  const entries = new Map<string, Entry<T>>();
  /** Na ordem de saída: os urgentes na frente. */
  const waiting: { key: string; id: string }[] = [];
  /** Chaves que já saíram num lote e ainda não voltaram. */
  const sent = new Set<string>();
  const listeners = new Set<() => void>();
  let flying = 0;
  let scheduled = false;

  const notify = () => listeners.forEach((l) => l());
  const set = (key: string, state: PreviewState<T>, attempts: number) => entries.set(key, { state, at: now(), attempts });
  const fresh = (e: Entry<T>) => now() - e.at < ttlMs;

  function pump() {
    scheduled = false;
    while (flying < concurrency && waiting.length) {
      const batch = waiting.splice(0, batchSize);
      flying++;
      for (const b of batch) sent.add(b.key);
      const settle = (answer: Record<string, T | null> | null) => {
        flying--;
        for (const { key, id } of batch) {
          sent.delete(key);
          const attempts = entries.get(key)?.attempts ?? 1;
          const data = answer ? answer[id] : undefined;
          set(key, answer === null ? ERROR : data == null ? EMPTY : { status: "ready", data }, attempts);
        }
        notify();
        pump();
      };
      fetchBatch(batch.map((b) => b.id)).then(settle, () => settle(null));
    }
  }

  function schedule() {
    if (scheduled) return;
    scheduled = true;
    defer(pump);
  }

  return {
    state: (key) => entries.get(key)?.state ?? IDLE,
    want: (key, id, urgent = false) => {
      const e = entries.get(key);
      const at = waiting.findIndex((w) => w.key === key);
      if (at >= 0) {
        // já na fila: o mouse em cima só passa na frente
        if (urgent && at > 0) waiting.unshift(...waiting.splice(at, 1));
        return;
      }
      if (sent.has(key)) return;
      if (e && (e.state.status === "ready" || e.state.status === "empty") && fresh(e)) return;
      if (e?.state.status === "error" && e.attempts >= maxAttempts && fresh(e)) return;
      const attempts = e?.state.status === "error" && fresh(e) ? e.attempts + 1 : 1;
      // com um resultado vencido na mão, ele segue na tela enquanto o novo não chega
      const keep = e && (e.state.status === "ready" || e.state.status === "empty") ? e.state : LOADING;
      entries.set(key, { state: keep, at: e?.at ?? now(), attempts });
      if (urgent) waiting.unshift({ key, id });
      else waiting.push({ key, id });
      if (keep === LOADING) notify();
      schedule();
    },
    unwant: (key) => {
      const at = waiting.findIndex((w) => w.key === key);
      if (at < 0) return;
      waiting.splice(at, 1);
      const e = entries.get(key);
      if (e?.state.status === "loading") {
        entries.delete(key);
        notify();
      }
    },
    subscribe: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    seed: (initial) => {
      for (const [key, data] of Object.entries(initial)) {
        // o que já está guardado (ou a caminho) vale mais: só preenche o que ainda não foi pedido
        if (entries.has(key) || sent.has(key) || waiting.some((w) => w.key === key)) continue;
        set(key, data == null ? EMPTY : { status: "ready", data }, 1);
      }
    },
  };
}
