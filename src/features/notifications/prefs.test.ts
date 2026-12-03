import { describe, expect, it } from "vitest";
import { DEFAULT_NOTIFICATION_PREFS } from "@vyz/shared";
import { isWeekend, pickDigestInsight, prefsFromRow, prefsToRow, quietToday, wantsInsight } from "./prefs";

const insight = (tone: "good" | "bad" | "info", dashboardId = "d1") => ({ tone, dashboardId, title: tone });

describe("preferências de notificação", () => {
  it("sem linha no banco, tudo ligado", () => {
    expect(prefsFromRow(null)).toEqual(DEFAULT_NOTIFICATION_PREFS);
  });

  it("vai e volta do formato do banco", () => {
    const p = { ...DEFAULT_NOTIFICATION_PREFS, wins: false, clientActivity: false, weekdaysOnly: true, mutedDashboardIds: ["d2"] };
    expect(prefsFromRow(prefsToRow(p))).toEqual(p);
  });

  it("o resumo pega o destaque mais importante entre os tipos ligados", () => {
    const list = [insight("good"), insight("bad"), insight("info")];
    expect(pickDigestInsight(DEFAULT_NOTIFICATION_PREFS, list)?.title).toBe("good");
    expect(pickDigestInsight({ ...DEFAULT_NOTIFICATION_PREFS, wins: false }, list)?.title).toBe("bad");
    expect(pickDigestInsight({ ...DEFAULT_NOTIFICATION_PREFS, wins: false, attention: false, ideas: false }, list)).toBeUndefined();
  });

  it("resumo desligado não manda nada", () => {
    expect(pickDigestInsight({ ...DEFAULT_NOTIFICATION_PREFS, digest: false }, [insight("bad")])).toBeUndefined();
  });

  it("dashboard silenciado fica de fora", () => {
    const p = { ...DEFAULT_NOTIFICATION_PREFS, mutedDashboardIds: ["d1"] };
    expect(wantsInsight(p, insight("bad", "d1"))).toBe(false);
    expect(pickDigestInsight(p, [insight("bad", "d1"), insight("info", "d2")])?.dashboardId).toBe("d2");
  });

  it("só dias úteis: sábado e domingo ficam em silêncio no fuso da pessoa", () => {
    // 2026-12-05 é sábado; 02:00 UTC ainda é sexta à noite em São Paulo
    expect(isWeekend(new Date("2026-12-05T02:00:00Z"), "America/Sao_Paulo")).toBe(false);
    expect(isWeekend(new Date("2026-12-05T15:00:00Z"), "America/Sao_Paulo")).toBe(true);
    expect(quietToday({ ...DEFAULT_NOTIFICATION_PREFS, weekdaysOnly: true }, new Date("2026-12-06T15:00:00Z"), "America/Sao_Paulo")).toBe(true);
    expect(quietToday(DEFAULT_NOTIFICATION_PREFS, new Date("2026-12-06T15:00:00Z"), "America/Sao_Paulo")).toBe(false);
  });
});
