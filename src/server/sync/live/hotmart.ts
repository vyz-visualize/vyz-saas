import "server-only";

// Hotmart (Payments API v1 /sales/history) -> CrmDataset (crm_daily).
// Traz vendas aprovadas (won), receita líquida/bruta (wonValue), reembolsos/cancelamentos (lost),
// total de pedidos (deals), valor bruto (value) e permite cálculo automático de ticket médio (wonValue / won).
// Docs: developers.hotmart.com/docs/pt-BR/v1/sales/sales-history/

import { CRM_TOTAL, crmInstant, crmNumber, type CrmDataset, type CrmDay } from "@/features/sync/crm";
import { localDate, type SyncRange } from "@/features/sync/dates";
import { HOTMART_PAYMENTS_API } from "@/server/integrations/providers/hotmart";
import { fetchJson } from "@/server/integrations/providers/http";
import { bearer } from "@/server/integrations/providers/oauth2";
import { getValidAccessToken } from "@/server/integrations/tokens";
import type { SyncAccount } from "../source";

const MAX_PAGES = 40;
const PAGE_SIZE = 500;

export type HotmartSaleItem = {
  product?: { id?: number | string; name?: string };
  buyer?: { email?: string; name?: string };
  purchase?: {
    transaction?: string;
    order_date?: number | string;
    approved_date?: number | string;
    status?: string;
    price?: { value?: number | string; currency_code?: string };
    hotmart_fee?: { total?: number | string; fixed?: number | string; percentage?: number | string };
    commission_as?: string;
  };
  commissions?: { value?: number | string; source?: string }[];
};

type HotmartHistoryResponse = {
  items?: HotmartSaleItem[];
  page_info?: { next_page_token?: string; total_results?: number };
};

const APPROVED_STATUSES = new Set(["APPROVED", "COMPLETE", "COMPLETED"]);
const REFUNDED_STATUSES = new Set(["REFUNDED", "CHARGEBACK", "CANCELLED", "CANCELED", "DISPUTE", "PROTESTED", "EXPIRED", "BLOCKED"]);

export type HotmartSaleClassification = "approved" | "refunded" | "pending";

export function classifyHotmartStatus(status: string | null | undefined): HotmartSaleClassification {
  const s = (status ?? "").trim().toUpperCase();
  if (APPROVED_STATUSES.has(s)) return "approved";
  if (REFUNDED_STATUSES.has(s)) return "refunded";
  return "pending";
}

function hotmartNetValue(item: HotmartSaleItem): { gross: number; net: number } {
  const gross = Math.max(0, crmNumber(item.purchase?.price?.value));
  const fee = Math.max(0, crmNumber(item.purchase?.hotmart_fee?.total));
  if (fee > 0 && gross >= fee) {
    return { gross, net: Math.round((gross - fee) * 100) / 100 };
  }
  const producerComm = item.commissions?.find((c) => (c.source ?? "").toUpperCase() === "PRODUCER");
  const commVal = Math.max(0, crmNumber(producerComm?.value));
  if (commVal > 0) {
    return { gross: gross || commVal, net: commVal };
  }
  return { gross, net: gross };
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

/** Mapeia vendas da Hotmart para linhas diárias de crm_daily (total "*" + pendentes). */
export function mapHotmartSalesToCrmDays(
  items: readonly HotmartSaleItem[],
  opts: { range: { from: string; to: string }; timeZone: string },
): CrmDay[] {
  const rows = new Map<string, CrmDay>();
  const seenTx = new Set<string>();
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

  for (const item of items) {
    const tx = item.purchase?.transaction?.trim();
    if (tx) {
      if (seenTx.has(tx)) continue;
      seenTx.add(tx);
    }
    const kind = classifyHotmartStatus(item.purchase?.status);
    const eventDate =
      inRange(crmInstant(kind === "approved" ? (item.purchase?.approved_date ?? item.purchase?.order_date) : item.purchase?.order_date)) ??
      inRange(crmInstant(item.purchase?.order_date));
    if (!eventDate) continue;

    const { gross, net } = hotmartNetValue(item);
    const total = at(eventDate, CRM_TOTAL, 0);
    total.deals += 1;
    total.leads += 1;
    total.value = Math.round((total.value + gross) * 100) / 100;

    if (kind === "approved") {
      total.won += 1;
      total.wonValue = Math.round((total.wonValue + net) * 100) / 100;
    } else if (kind === "refunded") {
      total.lost += 1;
    } else {
      const pending = at(eventDate, "Aguardando pagamento", 1);
      pending.deals += 1;
      pending.value = Math.round((pending.value + gross) * 100) / 100;
    }
  }

  return [...rows.values()].sort((a, b) => a.date.localeCompare(b.date) || a.stageOrder - b.stageOrder || a.stage.localeCompare(b.stage));
}

export async function fetchHotmartDataset(
  account: SyncAccount & { platform: "hotmart" },
  range: SyncRange,
): Promise<CrmDataset> {
  const token = await getValidAccessToken(account.connectionId);
  const startMs = Date.parse(`${range.from}T00:00:00Z`);
  const endMs = Date.parse(`${range.to}T23:59:59Z`);
  const items: HotmartSaleItem[] = [];
  let pageToken: string | undefined;

  for (let page = 0; page < MAX_PAGES; page++) {
    const url = new URL(`${HOTMART_PAYMENTS_API}/sales/history`);
    url.searchParams.set("start_date", String(startMs));
    url.searchParams.set("end_date", String(endMs));
    url.searchParams.set("max_results", String(PAGE_SIZE));
    if (pageToken) url.searchParams.set("page_token", pageToken);

    const res = await fetchJson<HotmartHistoryResponse>(url, {
      headers: bearer(token),
      label: "Hotmart: histórico de vendas",
      rejectCode: "provedor_recusou",
      timeoutMs: 30_000,
    });
    const batch = res.items ?? [];
    items.push(...batch);
    pageToken = res.page_info?.next_page_token;
    if (!pageToken || batch.length === 0) break;
  }

  return {
    platform: "hotmart",
    accountExternalId: account.externalId,
    range: { from: range.from, to: range.to },
    daily: mapHotmartSalesToCrmDays(items, { range, timeZone: account.timezone }),
  };
}
