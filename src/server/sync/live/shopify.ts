import "server-only";

// Shopify Admin REST API 2025-01 (/orders.json?status=any) -> CrmDataset (crm_daily).
// Mapeia financial_status paid/partially_paid (não cancelados) como vendas pagas,
// refunded/voided/cancelados como perdidas e pending/authorized como pendentes.

import { CRM_TOTAL, crmInstant, crmNumber, type CrmDataset, type CrmDay } from "@/features/sync/crm";
import { localDate, type SyncRange } from "@/features/sync/dates";
import { fetchJson } from "@/server/integrations/providers/http";
import { shopifyAuth } from "@/server/integrations/providers/shopify";
import { getValidAccessToken } from "@/server/integrations/tokens";
import type { SyncAccount } from "../source";

const MAX_PAGES = 40;
const PAGE_SIZE = 250;

export type ShopifyOrder = {
  id?: number | string;
  financial_status?: string;
  cancelled_at?: string | null;
  created_at?: string;
  processed_at?: string | null;
  total_price?: string | number;
  current_total_price?: string | number;
  total_discounts?: string | number;
};

type ShopifyOrdersResponse = { orders?: ShopifyOrder[] };

export type ShopifyOrderClassification = "paid" | "lost" | "pending";

export function classifyShopifyOrder(order: Pick<ShopifyOrder, "financial_status" | "cancelled_at">): ShopifyOrderClassification {
  if (order.cancelled_at) return "lost";
  const s = (order.financial_status ?? "").trim().toLowerCase();
  if (s === "paid" || s === "partially_paid" || s === "partially_refunded") return "paid";
  if (s === "refunded" || s === "voided") return "lost";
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

export function mapShopifyOrdersToCrmDays(
  orders: readonly ShopifyOrder[],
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
    const kind = classifyShopifyOrder(order);
    const eventDate = inRange(crmInstant(order.processed_at ?? order.created_at)) ?? inRange(crmInstant(order.created_at));
    if (!eventDate) continue;

    const gross = Math.max(0, Math.round(crmNumber(order.total_price) * 100) / 100);
    // current_total_price já desconta reembolsos parciais no Shopify
    const netRaw = order.current_total_price !== undefined ? crmNumber(order.current_total_price) : gross;
    const net = Math.max(0, Math.round((netRaw > 0 ? netRaw : gross) * 100) / 100);

    const total = at(eventDate, CRM_TOTAL, 0);
    total.deals += 1;
    total.leads += 1;
    total.value = Math.round((total.value + gross) * 100) / 100;

    if (kind === "paid") {
      total.won += 1;
      total.wonValue = Math.round((total.wonValue + net) * 100) / 100;
    } else if (kind === "lost") {
      total.lost += 1;
    } else {
      const pending = at(eventDate, "Aguardando pagamento", 1);
      pending.deals += 1;
      pending.value = Math.round((pending.value + gross) * 100) / 100;
    }
  }

  return [...rows.values()].sort((a, b) => a.date.localeCompare(b.date) || a.stageOrder - b.stageOrder || a.stage.localeCompare(b.stage));
}

export async function fetchShopifyDataset(
  account: SyncAccount & { platform: "shopify" },
  range: SyncRange,
): Promise<CrmDataset> {
  const packed = await getValidAccessToken(account.connectionId);
  const { baseUrl, headers } = shopifyAuth(packed);
  const orders: ShopifyOrder[] = [];
  let sinceId: string | undefined;

  for (let page = 0; page < MAX_PAGES; page++) {
    const url = new URL(`${baseUrl}/orders.json`);
    url.searchParams.set("status", "any");
    url.searchParams.set("limit", String(PAGE_SIZE));
    url.searchParams.set("created_at_min", `${range.from}T00:00:00Z`);
    url.searchParams.set("created_at_max", `${range.to}T23:59:59Z`);
    url.searchParams.set("fields", "id,financial_status,cancelled_at,created_at,processed_at,total_price,current_total_price");
    if (sinceId) url.searchParams.set("since_id", sinceId);

    const res = await fetchJson<ShopifyOrdersResponse>(url, {
      headers,
      label: "Shopify: pedidos",
      rejectCode: "provedor_recusou",
      timeoutMs: 30_000,
    });
    const batch = res.orders ?? [];
    orders.push(...batch);
    if (batch.length < PAGE_SIZE) break;
    const lastId = batch[batch.length - 1]?.id;
    if (lastId === undefined) break;
    sinceId = String(lastId);
  }

  return {
    platform: "shopify",
    accountExternalId: account.externalId,
    range: { from: range.from, to: range.to },
    daily: mapShopifyOrdersToCrmDays(orders, { range, timeZone: account.timezone }),
  };
}
