// Números do jeito que se lê no celular: "R$ 110 mil", "3,4×", "+8,2%".

import type { ApiKpi } from "@vyz/shared";

const nf = (o: Intl.NumberFormatOptions, v: number) => new Intl.NumberFormat("pt-BR", o).format(v);

// Abreviação feita aqui, e não com notation: "compact": o motor do app no celular
// ignora essa opção e mostraria "R$ 112.280,0" no lugar de "R$ 112,3 mil".
// (espaço que não quebra a linha entre o número e a unidade, como no formato do sistema)
const UNITS: [number, string][] = [
  [1e9, "\u00a0bi"],
  [1e6, "\u00a0mi"],
  [1e3, "\u00a0mil"],
];

/** Valor de 10 mil para cima em milhares, milhões ou bilhões, com uma casa. */
function short(v: number): { n: number; unit: string } {
  for (let i = 0; i < UNITS.length; i++) {
    const [size, unit] = UNITS[i];
    if (Math.abs(v) < size) continue;
    const n = Math.round((v / size) * 10) / 10;
    // 999.960 arredonda para 1.000 mil: sobe para a unidade de cima
    if (Math.abs(n) >= 1000 && i > 0) return { n: n / 1000, unit: UNITS[i - 1][1] };
    return { n, unit };
  }
  return { n: v, unit: "" };
}

export function money(v: number | null, currency = "BRL", compact = true): string {
  if (v === null) return "—";
  if (compact && Math.abs(v) >= 10_000) {
    const { n, unit } = short(v);
    return nf({ style: "currency", currency, minimumFractionDigits: 0, maximumFractionDigits: 1 }, n) + unit;
  }
  return nf({ style: "currency", currency, maximumFractionDigits: Math.abs(v) < 100 ? 2 : 0 }, v);
}

export function int(v: number | null, compact = true): string {
  if (v === null) return "—";
  if (compact && Math.abs(v) >= 10_000) {
    const { n, unit } = short(v);
    return nf({ maximumFractionDigits: 1 }, n) + unit;
  }
  return nf({ maximumFractionDigits: 0 }, v);
}

export function formatKpi(k: Pick<ApiKpi, "value" | "format">, currency: string, compact = true): string {
  const v = k.value;
  if (v === null) return "—";
  switch (k.format) {
    case "money":
      return money(v, currency, compact);
    case "pct":
      return nf({ style: "percent", maximumFractionDigits: 2 }, v);
    case "ratio":
      return `${nf({ maximumFractionDigits: 2 }, v)}×`;
    case "decimal":
      return nf({ maximumFractionDigits: 2 }, v);
    default:
      return int(v, compact);
  }
}

/** ROAS e outras razões: "3,4×". */
export function ratio(v: number | null): string {
  return v === null ? "—" : `${nf({ maximumFractionDigits: 2 }, v)}×`;
}

export function pct(v: number, digits = 1): string {
  return nf({ style: "percent", maximumFractionDigits: digits }, v);
}

/** Bom, ruim ou neutro, pelo sentido do indicador. */
export function deltaTone(k: Pick<ApiKpi, "delta" | "better">): "good" | "bad" | "neutral" {
  if (k.delta === null || k.better === "neutral" || k.delta === 0) return "neutral";
  return k.delta > 0 === (k.better === "up") ? "good" : "bad";
}

export function shortDate(iso: string): string {
  const [, m, d] = iso.split("-");
  return `${d}/${m}`;
}
