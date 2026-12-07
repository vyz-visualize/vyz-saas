import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const { rangeWindows } = await import("./meta");

describe("janelas das métricas por anúncio", () => {
  it("divide o período em semanas, sem buraco nem sobra", () => {
    const w = rangeWindows({ from: "2026-09-08", to: "2026-12-06" }, 7);
    expect(w[0]).toEqual({ from: "2026-09-08", to: "2026-09-14" });
    expect(w.at(-1)).toEqual({ from: "2026-12-01", to: "2026-12-06" });
    expect(w).toHaveLength(13);
    for (let i = 1; i < w.length; i++) expect(new Date(`${w[i].from}T00:00:00Z`).getTime() - new Date(`${w[i - 1].to}T00:00:00Z`).getTime()).toBe(86_400_000);
  });

  it("dia a dia e período de um dia só", () => {
    expect(rangeWindows({ from: "2026-12-01", to: "2026-12-03" }, 1).map((x) => x.from)).toEqual(["2026-12-01", "2026-12-02", "2026-12-03"]);
    expect(rangeWindows({ from: "2026-12-05", to: "2026-12-05" }, 7)).toEqual([{ from: "2026-12-05", to: "2026-12-05" }]);
  });
});
