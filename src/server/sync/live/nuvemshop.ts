import "server-only";

// Nuvemshop / Tiendanube API v1 (/orders) -> CrmDataset (crm_daily).
// Mapeia payment_status === "paid" (não cancelados) como vendas pagas,
// cancelados/reembolsados/voided como perdidas e pending/authorized como pendentes.

import { CRM_TOTAL, crmInstant, crmNumber, type CrmDataset, type CrmDay } from "@/features/sync/crm";
import { localDate, type SyncRange } from "@/features/sync/dates";
import { fetchJson } from "@/server/integrations/providers/http";
import { nuvemshopAuth } from "@/server/integrations/providers/nuvemshop";
import { getValidAccessToken } from "@/server/integrations/tokens";
import type { SyncAccount } from "../source";

const MAX_PAGES = 40;
const PAGE_SIZE = 200;

export type NuvemshopOrder = {
  id?: number | string;
  status?: string;
  payment_status?: string;
  created_at?: string;
  paid_at?: string | null;
  total?: string | number;
  subtotal?: string | number;
};

export type NuvemshopOrderClassification = "paid" | "lost" | "pending";

export function classifyNuvemshopOrder(order: Pick<NuvemshopOrder, "status" | "payment_status">): NuvemshopOrderClassification {
  const status = (order.status ?? "").trim().toLowerCase();
  const pay = (order.payment_status ?? "").trim().toLowerCase();
  if (status === "cancelled" || status === "canceled" || pay === "refunded" || pay === "voided" || pay === "abandoned") {
    return "lost";
  }
  if (pay === "paid") return "paid";
  return "pending";
}

const emptyDay = (date: string, stage: string, stageOrder: number): CrmDay => ({
  date,
  stage,
  stageOrder,
  deals: 0,
  value: 0,
  won: 0,
  wonValue: 0,
  lost: 0,
  leads: 0,
});

export function mapNuvemshopOrdersToCrmDays(
  orders: readonly NuvemshopOrder[],
  opts: { range: { from: string; to: string }; timeZone: string },
): CrmDay[] {
  const rows = new Map<string, CrmDay>();
  const seen = new Set<string>();
  const at = (date: string, stage: string, order: number) => {
    const key = `${date}|${stage}`;
    let r = rows.get(key);
    if (!r) rows.set(key, (r = emptyDay(date, stage, order)));
    return r;
  };
  const inRange = (d: Date | null): string | null => {
    if (!d || Number.isNaN(d.getTime())) return null;
    const iso = localDate(d, opts.timeZone);
    return iso >= opts.range.from && iso <= opts.range.to ? iso : null;
  };

  for (const order of orders) {
    const id = order.id !== undefined ? String(order.id) : "";
    if (id) {
      if (seen.has(id)) continue;
      seen.add(id);
    }
    const kind = classifyNuvemshopOrder(order);
    const eventDate = inRange(crmInstant(kind === "paid" ? (order.paid_at ?? order.created_at) : order.created_at)) ?? inRange(crmInstant(order.created_at));
    if (!eventDate) continue;

    const amount = Math.max(0, Math.round(crmNumber(order.total ?? order.subtotal) * 100) / 100);
    const total = at(eventDate, CRM_TOTAL, 0);
    total.deals += 1;
    total.leads += 1;
    total.value = Math.round((total.value + amount) * 100) / 100;

    if (kind === "paid") {
      total.won += 1;
      total.wonValue = Math.round((total.wonValue + amount) * 100) / 100;
    } else if (kind === "lost") {
      total.lost += 1;
    } else {
      const pending = at(eventDate, "Aguardando pagamento", 1);
      pending.deals += 1;
      pending.value = Math.round((pending.value + amount) * 100) / 100;
    }
  }

  return [...rows.values()].sort((a, b) => a.date.localeCompare(b.date) || a.stageOrder - b.stageOrder || a.stage.localeCompare(b.stage));
}

export async function fetchNuvemshopDataset(
  account: SyncAccount & { platform: "nuvemshop" },
  range: SyncRange,
): Promise<CrmDataset> {
  const packed = await getValidAccessToken(account.connectionId);
  const { baseUrl, headers } = nuvemshopAuth(packed);
  const orders: NuvemshopOrder[] = [];

  for (let page = 1; page <= MAX_PAGES; page++) {
    const url = new URL(`${baseUrl}/orders`);
    url.searchParams.set("created_at_min", `${range.from}T00:00:00Z`);
    url.searchParams.set("created_at_max", `${range.to}T23:59:59Z`);
    url.searchParams.set("per_page", String(PAGE_SIZE));
    url.searchParams.set("page", String(page));

    const batch = await fetchJson<NuvemshopOrder[]>(url, {
      headers,
      label: "Nuvemshop: pedidos",
      rejectCode: "provedor_recusou",
      timeoutMs: 30_000,
    });
    const list = Array.isArray(batch) ? batch : [];
    orders.push(...list);
    if (list.length < PAGE_SIZE) break;
  }

  return {
    platform: "nuvemshop",
    accountExternalId: account.externalId,
    range: { from: range.from, to: range.to },
    daily: mapNuvemshopOrdersToCrmDays(orders, { range, timeZone: account.timezone }),
  };
}
