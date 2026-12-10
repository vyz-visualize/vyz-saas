// "Últimos 14 dias" e "Últimos 60 dias" são relativos (?periodo=14d), como 7d/30d/mes; só o
// intervalo do calendário é personalizado. Links antigos (?periodo=custom&dias=14) continuam.

import { describe, expect, it } from "vitest";
import { presetOf } from "@/components/ui/DateRangePicker";
import { periodFromQuery, periodQuery, savedPeriod } from "@/features/dashboards/model";
import { PERIOD_LABEL } from "@/features/workspace/types";
import { dashboardRanges } from "./ranges";

const TODAY = "2026-12-10";
const fallback = { period: "30d" as const, customDays: 14 };

describe("atalhos relativos de 14 e 60 dias", () => {
  it.each([
    ["14d", 14, "2026-11-26"],
    ["60d", 60, "2026-10-11"],
  ] as const)("?periodo=%s: os %i dias até ontem, com o rótulo do atalho", (id, days, from) => {
    const choice = periodFromQuery({ periodo: id }, fallback);
    expect(choice.period).toBe(id);
    expect(periodQuery(choice)).toBe(`periodo=${id}`);
    const { current, previous } = dashboardRanges(choice.period, choice.customDays, TODAY);
    expect(current).toEqual({ from, to: "2026-12-09", days });
    expect(previous.days).toBe(days);
    expect(PERIOD_LABEL[id]).toBe(`Últimos ${days} dias`);
    expect(presetOf(id, null, new Date(2026, 11, 10))).toBe(id);
  });

  it("anda com o dia (relativo): amanhã, termina hoje", () => {
    expect(dashboardRanges("14d", 0, "2026-12-11").current).toEqual({ from: "2026-11-27", to: "2026-12-10", days: 14 });
  });

  it("o intervalo do calendário continua personalizado, com as datas", () => {
    const choice = periodFromQuery({ periodo: "custom", inicio: "2026-10-01", fim: "2026-10-31" }, fallback);
    expect(choice).toEqual({ period: "custom", customDays: 31, range: { from: "2026-10-01", to: "2026-10-31" } });
    expect(periodQuery(choice)).toBe("periodo=custom&inicio=2026-10-01&fim=2026-10-31&dias=31");
    expect(presetOf("custom", { from: new Date(2026, 9, 1), to: new Date(2026, 9, 31) }, new Date(2026, 11, 10))).toBeNull();
  });

  it("links antigos: custom com 14 dias até ontem ainda abre e mostra o atalho", () => {
    const old = periodFromQuery({ periodo: "custom", inicio: "2026-11-26", fim: "2026-12-09", dias: "14" }, fallback);
    expect(dashboardRanges(old.period, old.customDays, TODAY, old.range).current).toEqual({ from: "2026-11-26", to: "2026-12-09", days: 14 });
    expect(presetOf("custom", { from: new Date(2026, 10, 26), to: new Date(2026, 11, 9) }, new Date(2026, 11, 10))).toBe("14d");
    const older = periodFromQuery({ periodo: "custom", dias: "60" }, fallback);
    expect(dashboardRanges(older.period, older.customDays, TODAY).current.days).toBe(60);
  });

  it("o banco guarda 14d/60d como custom de 14/60 dias (o mesmo relativo)", () => {
    expect(savedPeriod({ period: "14d", customDays: 30 })).toEqual({ period: "custom", customDays: 14 });
    expect(savedPeriod({ period: "60d", customDays: 30 })).toEqual({ period: "custom", customDays: 60 });
    expect(savedPeriod({ period: "7d", customDays: 30 })).toEqual({ period: "7d", customDays: 30 });
    const kept = dashboardRanges("custom", 14, TODAY).current;
    expect(kept).toEqual(dashboardRanges("14d", 0, TODAY).current);
  });
});
