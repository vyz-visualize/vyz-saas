import "server-only";

// WooCommerce REST API v3 (/wp-json/wc/v3/orders) -> CrmDataset (crm_daily).
// Mapeia completed/processing -> won (receita), refunded/cancelled/failed -> lost,
// pending/on-hold -> etapa "Aguardando pagamento", com ticket médio automático (wonValue / won).

import { CRM_TOTAL, crmInstant, crmNumber, type CrmDataset, type CrmDay } from "@/features/sync/crm";
import { localDate, type SyncRange } from "@/features/sync/dates";
import { fetchJson } from "@/server/integrations/providers/http";
import { woocommerceAuth } from "@/server/integrations/providers/woocommerce";
import { getValidAccessToken } from "@/server/integrations/tokens";
import type { SyncAccount } from "../source";

const MAX_PAGES = 50;
const PAGE_SIZE = 100;

export type WooCommerceOrder = {
  id?: number | string;
  status?: string;
  total?: string | number;
  date_created_gmt?: string;
  date_created?: string;
  date_paid_gmt?: string | null;
  date_paid?: string | null;
};

const PAID_STATUSES = new Set(["completed", "processing"]);
const LOST_STATUSES = new Set(["refunded", "cancelled", "canceled", "failed", "trash"]);

export type WooOrderClassification = "paid" | "lost" | "pending";

export function classifyWooOrderStatus(status: string | null | undefined): WooOrderClassification {
  const s = (status ?? "").trim().toLowerCase();
  if (PAID_STATUSES.has(s)) return "paid";
  if (LOST_STATUSES.has(s)) return "lost";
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

function wooDate(raw: string | null | undefined): Date | null {
  if (!raw) return null;
  const s = raw.trim();
  // date_*_gmt vem como "2026-12-20T14:00:00" sem Z
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}$/.test(s)) return crmInstant(`${s}Z`);
  return crmInstant(s);
}

export function mapWooOrdersToCrmDays(
  orders: readonly WooCommerceOrder[],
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
    const kind = classifyWooOrderStatus(order.status);
    const created = wooDate(order.date_created_gmt ?? order.date_created);
    const paid = wooDate(order.date_paid_gmt ?? order.date_paid);
    const eventDate = inRange(kind === "paid" ? (paid ?? created) : created) ?? inRange(created);
    if (!eventDate) continue;

    const amount = Math.max(0, Math.round(crmNumber(order.total) * 100) / 100);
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

export async function fetchWooCommerceDataset(
  account: SyncAccount & { platform: "woocommerce" },
  range: SyncRange,
): Promise<CrmDataset> {
  const packed = await getValidAccessToken(account.connectionId);
  const { baseUrl, authHeader } = woocommerceAuth(packed);
  const orders: WooCommerceOrder[] = [];

  for (let page = 1; page <= MAX_PAGES; page++) {
    const url = new URL(`${baseUrl}/wp-json/wc/v3/orders`);
    url.searchParams.set("after", `${range.from}T00:00:00Z`);
    url.searchParams.set("before", `${range.to}T23:59:59Z`);
    url.searchParams.set("per_page", String(PAGE_SIZE));
    url.searchParams.set("page", String(page));

    const batch = await fetchJson<WooCommerceOrder[]>(url, {
      headers: { Authorization: authHeader },
      label: "WooCommerce: pedidos",
      rejectCode: "provedor_recusou",
      timeoutMs: 30_000,
    });
    const list = Array.isArray(batch) ? batch : [];
    orders.push(...list);
    if (list.length < PAGE_SIZE) break;
  }

  return {
    platform: "woocommerce",
    accountExternalId: account.externalId,
    range: { from: range.from, to: range.to },
    daily: mapWooOrdersToCrmDays(orders, { range, timeZone: account.timezone }),
  };
}
