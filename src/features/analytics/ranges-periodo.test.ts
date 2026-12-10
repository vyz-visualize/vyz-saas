import { afterEach, describe, expect, it, vi } from "vitest";
import { periodFromQuery, periodQuery } from "@/features/dashboards/model";
import { periodDays } from "@/features/workspace/types";
import { localDate } from "@/features/sync/dates";
import { customRange, dashboardRanges, maturingDaysIn, rangeText } from "./ranges";
import { sampleRows } from "./preview";

const TODAY = "2026-12-09";

describe("intervalo do período (uma função só)", () => {
  it("atalhos terminam ontem; o anterior tem os mesmos dias logo antes", () => {
    expect(dashboardRanges("7d", 0, TODAY)).toEqual({ current: { from: "2026-12-02", to: "2026-12-08", days: 7 }, previous: { from: "2026-11-25", to: "2026-12-01", days: 7 } });
    expect(dashboardRanges("30d", 0, TODAY).current).toEqual({ from: "2026-11-09", to: "2026-12-08", days: 30 });
  });

  it("Este mês: do dia 1 até ontem (o texto e os dias saem da mesma conta)", () => {
    const { current, previous } = dashboardRanges("mes", 0, TODAY);
    expect(current).toEqual({ from: "2026-12-01", to: "2026-12-08", days: 8 });
    expect(previous).toEqual({ from: "2026-11-23", to: "2026-11-30", days: 8 });
    expect(rangeText(current)).toBe("1 dez – 8 dez");
  });

  it("personalizado escolhido no calendário: as datas de verdade, nunca hoje − N dias", () => {
    const { current, previous } = dashboardRanges("custom", 31, TODAY, { from: "2026-08-01", to: "2026-08-31" });
    expect(current).toEqual({ from: "2026-08-01", to: "2026-08-31", days: 31 });
    // o anterior: o mesmo tamanho, imediatamente antes do início
    expect(previous).toEqual({ from: "2026-07-01", to: "2026-07-31", days: 31 });
    expect(dashboardRanges("custom", 7, TODAY, { from: "2026-08-10", to: "2026-08-16" }).current).toEqual({ from: "2026-08-10", to: "2026-08-16", days: 7 });
  });

  it("link antigo (?periodo=custom&dias=N, sem datas): os N dias até ontem", () => {
    expect(dashboardRanges("custom", 14, TODAY).current).toEqual({ from: "2026-11-25", to: "2026-12-08", days: 14 });
  });

  it("virada de mês e de ano", () => {
    expect(dashboardRanges("7d", 0, "2027-01-03").current).toEqual({ from: "2026-12-27", to: "2027-01-02", days: 7 });
    expect(dashboardRanges("mes", 0, "2027-01-01").current).toEqual({ from: "2026-12-01", to: "2026-12-31", days: 31 });
    const { current, previous } = dashboardRanges("custom", 10, "2027-02-01", { from: "2026-12-28", to: "2027-01-06" });
    expect(current.days).toBe(10);
    expect(previous).toEqual({ from: "2026-12-18", to: "2026-12-27", days: 10 });
    expect(rangeText(current)).toBe("28 dez 2026 – 6 jan 2027");
  });

  it("datas fora do lugar: invertidas se acertam, depois de ontem cortam em ontem, mais de 60 dias cortam pelo começo", () => {
    expect(customRange("2026-08-31", "2026-08-01", TODAY)).toEqual({ from: "2026-08-01", to: "2026-08-31" });
    expect(customRange("2026-12-01", "2026-12-20", TODAY)).toEqual({ from: "2026-12-01", to: "2026-12-08" });
    expect(customRange("2026-12-10", "2026-12-20", TODAY)).toBeNull();
    expect(customRange("2026-01-01", "2026-06-30", TODAY)).toEqual({ from: "2026-05-02", to: "2026-06-30" });
    expect(customRange("2026-13-01", "2026-12-01", TODAY)).toBeNull();
  });

  it("maturação: só os últimos dias até ontem; um período no passado não tem", () => {
    expect(maturingDaysIn({ to: "2026-12-08" }, TODAY)).toBe(3);
    expect(maturingDaysIn({ to: "2026-12-07" }, TODAY)).toBe(2);
    expect(maturingDaysIn({ to: "2026-08-31" }, TODAY)).toBe(0);
  });
});

describe("fuso de São Paulo", () => {
  afterEach(() => vi.useRealTimers());

  it("às 22h de 09/12 em São Paulo (já 10/12 em UTC), Este mês vai de 1 a 8 de dezembro", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-10T01:00:00Z"));
    expect(localDate(new Date())).toBe("2026-12-09");
    expect(periodDays({ period: "mes", customDays: 0 })).toBe(8);
  });
});

describe("as datas da URL chegam à consulta", () => {
  it("?periodo=custom&inicio=&fim= → o intervalo que a consulta usa", () => {
    const choice = periodFromQuery({ periodo: "custom", inicio: "2026-08-10", fim: "2026-08-16" }, { period: "30d", customDays: 14 });
    expect(choice).toEqual({ period: "custom", customDays: 7, range: { from: "2026-08-10", to: "2026-08-16" } });
    // o mesmo caminho do servidor: dashboardRanges recebe o range e as linhas da consulta são dessas datas
    const rows = sampleRows("meta", { period: choice.period, customDays: choice.customDays, range: choice.range, today: TODAY });
    expect(rows.current).toMatchObject({ from: "2026-08-10", to: "2026-08-16" });
    expect(rows.previous).toMatchObject({ from: "2026-08-03", to: "2026-08-09" });
    expect(rows.accountDaily.every((r) => r.date >= "2026-08-03" && r.date <= "2026-08-16")).toBe(true);
  });

  it("a URL de volta guarda as datas (e os dias, para links antigos); os atalhos seguem como antes", () => {
    expect(periodQuery({ period: "custom", customDays: 31, range: { from: "2026-08-01", to: "2026-08-31" } })).toBe("periodo=custom&inicio=2026-08-01&fim=2026-08-31&dias=31");
    expect(periodQuery({ period: "7d", customDays: 14 })).toBe("periodo=7d");
    expect(periodFromQuery({ periodo: "custom", dias: "7" }, { period: "30d", customDays: 14 })).toEqual({ period: "custom", customDays: 7 });
    expect(periodFromQuery({ periodo: "mes", inicio: "2026-08-01", fim: "2026-08-31" }, { period: "30d", customDays: 14 }).range).toBeUndefined();
  });
});
