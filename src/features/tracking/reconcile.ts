// O que gravar depois de uma verificação: alerta novo, alerta que continua (só atualiza o
// "visto por último" e os números) e alerta que parou de disparar (resolve sozinho).
// Um alerta aberto por identidade (alertKey): o mesmo problema não duplica.

import { alertKey, type FiredAlert } from "./rules";

export type OpenAlert = {
  id: string;
  rule: FiredAlert["rule"];
  accountId: string;
  campaignId: string | null;
  pixelId: string | null;
  event: string | null;
};

export type Reconciled = {
  insert: FiredAlert[];
  /** Continuam disparando: last_seen = agora e os números novos. */
  touch: { id: string; alert: FiredAlert }[];
  /** Pararam de disparar: resolved_at = agora. */
  resolve: string[];
};

/**
 * `checkedAccounts`: as contas que esta verificação olhou. Alerta aberto de conta que não foi
 * olhada (sem dados novos, desligada no meio) fica como está: não resolve por falta de olhar.
 */
export function reconcile(open: OpenAlert[], fired: FiredAlert[], checkedAccounts: Iterable<string>): Reconciled {
  const checked = new Set(checkedAccounts);
  const openByKey = new Map(open.map((o) => [alertKey(o), o]));
  const seen = new Set<string>();
  const out: Reconciled = { insert: [], touch: [], resolve: [] };

  for (const a of fired) {
    const key = alertKey(a);
    if (seen.has(key)) continue; // a mesma regra duas vezes na mesma verificação
    seen.add(key);
    const existing = openByKey.get(key);
    if (existing) out.touch.push({ id: existing.id, alert: a });
    else out.insert.push(a);
  }
  for (const [key, o] of openByKey) {
    if (!seen.has(key) && checked.has(o.accountId)) out.resolve.push(o.id);
  }
  return out;
}

/** "Verificar agora": pode de novo? Devolve os minutos que faltam (0 = pode). */
export function cooldownLeft(lastManualAt: string | null, now: Date, minutes: number): number {
  if (!lastManualAt) return 0;
  const left = Date.parse(lastManualAt) + minutes * 60_000 - now.getTime();
  return left > 0 ? Math.ceil(left / 60_000) : 0;
}
