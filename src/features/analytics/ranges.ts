// Intervalos de um dashboard: o período atual termina ontem (no fuso da conta,
// porque hoje ainda está acontecendo) ou é o intervalo escolhido no calendário, e o
// anterior tem os mesmos dias logo antes. "Este mês" vai do dia 1 até ontem.

import { addDays, dayNumber, isIsoDate } from "@/features/sync/dates";
import type { PeriodId } from "@/features/workspace/types";
import type { DateRange } from "./types";

/** Dias com conversões ainda chegando (as plataformas revisam esses dias). */
export const MATURING_DAYS = 3;
export const MAX_CUSTOM_DAYS = 60;

const PERIOD_IDS: readonly PeriodId[] = ["7d", "14d", "30d", "60d", "mes", "custom"];
export const isPeriodId = (v: unknown): v is PeriodId => (PERIOD_IDS as readonly unknown[]).includes(v);

/** Um intervalo de datas escolhido no calendário (AAAA-MM-DD, as duas pontas inclusas). */
export type IsoRange = { from: string; to: string };

/**
 * O intervalo escolhido, conferido: datas válidas, na ordem, terminando no máximo ontem (hoje
 * ainda está acontecendo) e com até MAX_CUSTOM_DAYS dias (corta pelo começo). Inválido: null.
 */
export function customRange(from: string | null | undefined, to: string | null | undefined, today: string): IsoRange | null {
  if (!from || !to || !isIsoDate(from) || !isIsoDate(to)) return null;
  let lo = from <= to ? from : to;
  let hi = from <= to ? to : from;
  const yesterday = addDays(today, -1);
  if (lo > yesterday) return null;
  if (hi > yesterday) hi = yesterday;
  if (dayNumber(hi) - dayNumber(lo) + 1 > MAX_CUSTOM_DAYS) lo = addDays(hi, -(MAX_CUSTOM_DAYS - 1));
  return { from: lo, to: hi };
}

/**
 * O período do dashboard em datas: a única conta, usada pela consulta, pelo calendário e pelos
 * textos. O atual termina ontem ("Este mês": do dia 1 até ontem), ou é o intervalo escolhido no
 * calendário (`range`, com "Personalizado"); o anterior tem os mesmos dias, logo antes do início.
 * Sem `range` (links antigos ?periodo=custom&dias=N), o personalizado são os N dias até ontem.
 */
export function dashboardRanges(period: PeriodId, customDays: number, today: string, range?: IsoRange | null): { current: DateRange; previous: DateRange } {
  if (!isIsoDate(today)) throw new RangeError(`Data inválida: ${today}`);
  const picked = period === "custom" && range ? customRange(range.from, range.to, today) : null;
  let from: string;
  let to: string;
  if (picked) {
    from = picked.from;
    to = picked.to;
  } else {
    to = addDays(today, -1);
    let days: number;
    switch (period) {
      case "7d":
        days = 7;
        break;
      case "14d":
        days = 14;
        break;
      case "30d":
        days = 30;
        break;
      case "60d":
        days = 60;
        break;
      case "mes":
        days = dayNumber(to) - dayNumber(`${to.slice(0, 8)}01`) + 1;
        break;
      default:
        days = Math.min(MAX_CUSTOM_DAYS, Math.max(3, Math.round(customDays) || 14));
    }
    from = addDays(to, -(days - 1));
  }
  const days = dayNumber(to) - dayNumber(from) + 1;
  const prevTo = addDays(from, -1);
  return { current: { from, to, days }, previous: { from: addDays(prevTo, -(days - 1)), to: prevTo, days } };
}

/** Data do calendário (meia-noite local) → "AAAA-MM-DD". */
export const isoOfDay = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
/** "AAAA-MM-DD" → data do calendário (meia-noite local). */
export const dayOfIso = (iso: string) => new Date(Number(iso.slice(0, 4)), Number(iso.slice(5, 7)) - 1, Number(iso.slice(8, 10)));

const MONTHS_SHORT = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
const shortDay = (iso: string) => `${Number(iso.slice(8, 10))} ${MONTHS_SHORT[Number(iso.slice(5, 7)) - 1]}`;

/** "9 nov – 8 dez"; anos diferentes, "20 dez 2025 – 10 jan 2026": o texto do período em todo lugar. */
export function rangeText(r: Pick<DateRange, "from" | "to">): string {
  if (r.from.slice(0, 4) === r.to.slice(0, 4)) return `${shortDay(r.from)} – ${shortDay(r.to)}`;
  return `${shortDay(r.from)} ${r.from.slice(0, 4)} – ${shortDay(r.to)} ${r.to.slice(0, 4)}`;
}

/**
 * Quantos dias do fim do período ainda estão em maturação: os últimos MATURING_DAYS até ontem.
 * Período que terminou antes disso (personalizado no passado) não tem dia em maturação.
 */
export function maturingDaysIn(range: Pick<DateRange, "to">, today: string, maturingDays = MATURING_DAYS): number {
  const first = addDays(today, -maturingDays);
  return range.to < first ? 0 : Math.min(maturingDays, dayNumber(range.to) - dayNumber(first) + 1);
}

/** Primeiro dia em maturação do período, ou null quando o período é curto demais. */
export function maturingStart(range: DateRange, maturingDays = MATURING_DAYS): string | null {
  const n = Math.min(maturingDays, range.days - 1);
  return n > 0 ? addDays(range.to, -(n - 1)) : null;
}

/** "2026-10-29" → "29/10". */
export const ddmm = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;

/** "2026-10-29" → "29/10/2026". */
export const ddmmyyyyIso = (iso: string) => `${ddmm(iso)}/${iso.slice(0, 4)}`;
