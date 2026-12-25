import "server-only";

// Kiwify (Public API v1 /sales) -> CrmDataset (crm_daily).
// Traz vendas pagas (won), receita (wonValue), reembolsos/chargebacks (lost),
// pedidos (deals), valor bruto (value) e ticket médio (wonValue / won) por dia.
// Docs: docs.kiwify.com.br/api-reference/sales/list-sales

import { CRM_TOTAL, crmInstant, crmNumber, type CrmDataset, type CrmDay } from "@/features/sync/crm";
import { localDate, type SyncRange } from "@/features/sync/dates";
import { fetchJson } from "@/server/integrations/providers/http";
import { KIWIFY_API_BASE, kiwifyAuth } from "@/server/integrations/providers/kiwify";
import { bearer } from "@/server/integrations/providers/oauth2";
import { getValidAccessToken } from "@/server/integrations/tokens";
import type { SyncAccount } from "../source";

const MAX_PAGES = 50;
const PAGE_SIZE = 100;

export type KiwifySaleItem = {
  id?: string;
  reference?: string;
  status?: string;
  created_at?: string | number;
  updated_at?: string | number;
  approved_date?: string | number;
  net_amount?: number | string;
  /** Em centavos na API pública da Kiwify. */
  payment?: {
    charge_amount?: number | string;
    net_amount?: number | string;
    product_base_price?: number | string;
  };
  product?: { id?: string; name?: string };
};

type KiwifySalesResponse = {
  data?: KiwifySaleItem[];
  pagination?: {
    count?: number;
    page_number?: number;
    page_size?: number;
  };
};

const PAID_STATUSES = new Set(["paid", "approved", "completed"]);
const REFUNDED_STATUSES = new Set(["refunded", "chargedback", "chargeback", "refused", "canceled", "cancelled", "dispute"]);

export type KiwifySaleClassification = "paid" | "refunded" | "pending";

export function classifyKiwifyStatus(status: string | null | undefined): KiwifySaleClassification {
  const s = (status ?? "").trim().toLowerCase();
  if (PAID_STATUSES.has(s)) return "paid";
  if (REFUNDED_STATUSES.has(s)) return "refunded";
  return "pending";
}

/** A API pública da Kiwify retorna valores monetários em centavos inteiros (ex.: 19700 = R$ 197,00). */
function kiwifyAmountToBrl(raw: number | string | undefined): number {
  const n = crmNumber(raw);
  if (n <= 0) return 0;
  // se vier inteiro (centavos da API pública), converte para reais; se já tiver casa decimal explícita, mantém
  return Number.isInteger(n) ? Math.round(n) / 100 : Math.round(n * 100) / 100;
}

function kiwifyAmounts(item: KiwifySaleItem): { gross: number; net: number } {
  const net = kiwifyAmountToBrl(item.net_amount ?? item.payment?.net_amount);
  const gross = kiwifyAmountToBrl(item.payment?.charge_amount ?? item.payment?.product_base_price);
  return {
    gross: gross || net,
    net: net || gross,
  };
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

/** Mapeia vendas da Kiwify para linhas diárias de crm_daily (total "*" + pendentes). */
export function mapKiwifySalesToCrmDays(
  items: readonly KiwifySaleItem[],
  opts: { range: { from: string; to: string }; timeZone: string },
): CrmDay[] {
  const rows = new Map<string, CrmDay>();
  const seenIds = new Set<string>();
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
    const id = (item.id ?? item.reference)?.trim();
    if (id) {
      if (seenIds.has(id)) continue;
      seenIds.add(id);
    }
    const kind = classifyKiwifyStatus(item.status);
    const eventDate =
      inRange(crmInstant(kind === "paid" ? (item.approved_date ?? item.created_at) : item.created_at)) ??
      inRange(crmInstant(item.created_at));
    if (!eventDate) continue;

    const { gross, net } = kiwifyAmounts(item);
    const total = at(eventDate, CRM_TOTAL, 0);
    total.deals += 1;
    total.leads += 1;
    total.value = Math.round((total.value + gross) * 100) / 100;

    if (kind === "paid") {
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

export async function fetchKiwifyDataset(
  account: SyncAccount & { platform: "kiwify" },
  range: SyncRange,
): Promise<CrmDataset> {
  const packed = await getValidAccessToken(account.connectionId);
  const { accountId, token } = kiwifyAuth(packed);
  const items: KiwifySaleItem[] = [];

  for (let page = 1; page <= MAX_PAGES; page++) {
    const url = new URL(`${KIWIFY_API_BASE}/sales`);
    url.searchParams.set("start_date", range.from);
    url.searchParams.set("end_date", range.to);
    url.searchParams.set("page_size", String(PAGE_SIZE));
    url.searchParams.set("page_number", String(page));

    const res = await fetchJson<KiwifySalesResponse>(url, {
      headers: bearer(token, { "x-kiwify-account-id": accountId }),
      label: "Kiwify: vendas",
      rejectCode: "provedor_recusou",
      timeoutMs: 30_000,
    });
    const batch = res.data ?? [];
    items.push(...batch);
    if (batch.length < PAGE_SIZE) break;
  }

  return {
    platform: "kiwify",
    accountExternalId: account.externalId,
    range: { from: range.from, to: range.to },
    daily: mapKiwifySalesToCrmDays(items, { range, timeZone: account.timezone }),
  };
}
