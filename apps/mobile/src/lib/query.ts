// Leitura da API com memória: a tela mostra na hora o que já veio antes e
// atualiza por trás (o app abre rápido e as abas não piscam ao voltar). A
// memória é por caminho da API e vale enquanto o app está aberto; sair da conta
// limpa tudo. Duas telas pedindo o mesmo caminho ao mesmo tempo dividem uma
// chamada só.

import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { api } from "./api";

const cache = new Map<string, unknown>();
const listeners = new Map<string, Set<() => void>>();
/** Telas abertas lendo cada caminho (para atualizar quando algo muda). */
const mounted = new Map<string, Set<() => Promise<void>>>();
const inflight = new Map<string, Promise<unknown>>();
/** Muda ao sair da conta: resposta de uma sessão anterior não entra na memória. */
let generation = 0;

function emit(path: string) {
  listeners.get(path)?.forEach((fn) => fn());
}

function subscribe(path: string | null, fn: () => void) {
  if (!path) return () => {};
  const set = listeners.get(path) ?? new Set();
  set.add(fn);
  listeners.set(path, set);
  return () => {
    set.delete(fn);
  };
}

function fetchOnce<T>(path: string): Promise<T> {
  const running = inflight.get(path);
  if (running) return running as Promise<T>;
  const mine = generation;
  const p = api<T>(path)
    .then((data) => {
      if (mine === generation) {
        cache.set(path, data);
        emit(path);
      }
      return data;
    })
    .finally(() => inflight.delete(path));
  inflight.set(path, p);
  return p;
}

/** Esquece o que foi lido (ao sair da conta). */
export function clearApiCache() {
  generation++;
  cache.clear();
  inflight.clear();
}

/**
 * Algo mudou (criou, compartilhou, tirou acesso): os caminhos que começam assim são
 * lidos de novo nas telas abertas (o conteúdo anterior fica na tela enquanto isso) e
 * esquecidos nas fechadas.
 */
export function invalidateApi(prefix: string) {
  const keys = new Set([...cache.keys(), ...mounted.keys()]);
  for (const key of keys) {
    if (!key.startsWith(prefix)) continue;
    const live = mounted.get(key);
    const reload = live?.values().next().value;
    if (reload) void reload();
    else cache.delete(key);
  }
}

export type ApiState<T> = {
  data: T | undefined;
  error: string | null;
  /** Primeira leitura (sem nada para mostrar ainda). */
  loading: boolean;
  /** Atualizando com o conteúdo anterior na tela. */
  refreshing: boolean;
  reload: () => Promise<void>;
};

/** GET com memória. path null = ainda não dá para ler (ex.: sem organização escolhida). */
export function useApi<T>(path: string | null): ApiState<T> {
  const data = useSyncExternalStore(
    (fn) => subscribe(path, fn),
    () => (path ? (cache.get(path) as T | undefined) : undefined),
    () => undefined,
  );
  const [status, setStatus] = useState<{ path: string | null; error: string | null; busy: boolean }>({ path, error: null, busy: !!path });

  const reload = useCallback(async () => {
    if (!path) return;
    setStatus({ path, error: null, busy: true });
    try {
      await fetchOnce<T>(path);
      setStatus({ path, error: null, busy: false });
    } catch (err) {
      setStatus({ path, error: (err as Error).message || "Algo deu errado. Tente de novo.", busy: false });
    }
  }, [path]);

  useEffect(() => {
    if (!path) return;
    const set = mounted.get(path) ?? new Set();
    set.add(reload);
    mounted.set(path, set);
    void reload();
    return () => {
      set.delete(reload);
      if (set.size === 0) mounted.delete(path);
    };
  }, [path, reload]);

  // o estado de uma leitura anterior (outro caminho) não vale para esta
  const current = status.path === path ? status : { error: null, busy: !!path };
  return { data, error: current.error, loading: current.busy && data === undefined, refreshing: current.busy && data !== undefined, reload };
}
