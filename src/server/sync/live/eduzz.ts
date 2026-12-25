import "server-only";

// Eduzz MyEduzz API v1 (/myeduzz/v1/sales) -> CrmDataset (crm_daily).
// Mapeia status "paid" -> won (receita netGain/grossGain), refunded/canceled/expired -> lost,
// open/waitingPayment/processing/recovering -> etapa "Aguardando pagamento".

import { CRM_TOTAL, crmInstant, crmNumber, type CrmDataset, type CrmDay } from "@/features/sync/crm";
import { localDate, type SyncRange } from "@/features/sync/dates";
import { EDUZZ_API_BASE } from "@/server/integrations/providers/eduzz";
import { fetchJson } from "@/server/integrations/providers/http";
import { bearer } from "@/server/integrations/providers/oauth2";
import { getValidAccessToken } from "@/server/integrations/tokens";
import type { SyncAccount } from "../source";

const MAX_PAGES = 30;
const PAGE_SIZE = 100;

export type EduzzSaleItem = {
  id?: string | number;
  status?: string;
  createdAt?: string;
  paidAt?: string | null;
  grossGain?: { value?: number | string; currency?: string } | null;
  netGain?: { value?: number | string; currency?: string } | null;
  total?: { value?: number | string; currency?: string } | null;
};

type EduzzSalesResponse = {
  pages?: number;
  page?: number;
  items?: EduzzSaleItem[];
};

const LOST_STATUSES = new Set(["refunded", "waitingrefund", "canceled", "cancelled", "expired", "duplicated"]);

export type EduzzSaleClassification = "paid" | "lost" | "pending";

export function classifyEduzzStatus(status: string | null | undefined): EduzzSaleClassification {
  const s = (status ?? "").trim().toLowerCase();
  if (s === "paid") return "paid";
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

export function mapEduzzSalesToCrmDays(
  items: readonly EduzzSaleItem[],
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

  for (const item of items) {
    const id = item.id !== undefined ? String(item.id) : "";
    if (id) {
      if (seen.has(id)) continue;
      seen.add(id);
    }
    const kind = classifyEduzzStatus(item.status);
    const eventDate = inRange(crmInstant(kind === "paid" ? (item.paidAt ?? item.createdAt) : item.createdAt)) ?? inRange(crmInstant(item.createdAt));
    if (!eventDate) continue;

    const gross = Math.max(0, Math.round(crmNumber(item.total?.value ?? item.grossGain?.value ?? item.netGain?.value) * 100) / 100);
    const net = Math.max(0, Math.round(crmNumber(item.netGain?.value ?? item.grossGain?.value ?? item.total?.value) * 100) / 100);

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

export async function fetchEduzzDataset(
  account: SyncAccount & { platform: "eduzz" },
  range: SyncRange,
): Promise<CrmDataset> {
  const token = await getValidAccessToken(account.connectionId);
  const items: EduzzSaleItem[] = [];

  for (let page = 1; page <= MAX_PAGES; page++) {
    const url = new URL(`${EDUZZ_API_BASE}/sales`);
    url.searchParams.set("startDate", `${range.from}T00:00:00Z`);
    url.searchParams.set("endDate", `${range.to}T23:59:59Z`);
    url.searchParams.set("referenceDate", "createdAt");
    url.searchParams.set("page", String(page));
    url.searchParams.set("itemsPerPage", String(PAGE_SIZE));

    const res = await fetchJson<EduzzSalesResponse>(url, {
      headers: bearer(token),
      label: "Eduzz: vendas",
      rejectCode: "provedor_recusou",
      timeoutMs: 30_000,
    });
    const batch = res.items ?? [];
    items.push(...batch);
    const totalPages = res.pages ?? page;
    if (page >= totalPages || batch.length < PAGE_SIZE) break;
  }

  return {
    platform: "eduzz",
    accountExternalId: account.externalId,
    range: { from: range.from, to: range.to },
    daily: mapEduzzSalesToCrmDays(items, { range, timeZone: account.timezone }),
  };
}
