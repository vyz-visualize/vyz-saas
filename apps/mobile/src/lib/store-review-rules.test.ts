import { describe, expect, it } from "vitest";
import {
  REVIEW_COOLDOWN_MS,
  emptyReviewState,
  isReviewEligible,
  markReviewPrompted,
  normalizeReviewState,
  recordClientShare,
  recordSummarySession,
} from "./store-review-rules";

const NOW = Date.parse("2026-12-26T12:00:00Z");

describe("avaliação na loja", () => {
  it("não pede antes de 3 sessões distintas nem antes do primeiro compartilhamento", () => {
    let state = emptyReviewState("1.0.2");
    state = recordSummarySession(state, "s1");
    state = recordSummarySession(state, "s1");
    state = recordSummarySession(state, "s2");
    expect(state.summarySessions).toEqual(["s1", "s2"]);
    expect(isReviewEligible(state, NOW, "1.0.2")).toBe(false);
    state = recordSummarySession(state, "s3");
    expect(isReviewEligible(state, NOW, "1.0.2")).toBe(true);
  });

  it("o primeiro link compartilhado libera o pedido", () => {
    const state = recordClientShare(emptyReviewState("1.0.2"));
    expect(isReviewEligible(state, NOW, "1.0.2")).toBe(true);
  });

  it("respeita o intervalo de 90 dias", () => {
    let state = recordClientShare(emptyReviewState("1.0.2"));
    state = markReviewPrompted(state, NOW, "1.0.2");
    expect(isReviewEligible(state, NOW + REVIEW_COOLDOWN_MS - 1, "1.0.2")).toBe(false);
    expect(isReviewEligible(state, NOW + REVIEW_COOLDOWN_MS, "1.0.2")).toBe(true);
  });

  it("limita a 2 solicitações por versão e zera a contagem numa versão nova", () => {
    let state = recordClientShare(emptyReviewState("1.0.2"));
    state = markReviewPrompted(state, NOW, "1.0.2");
    state = markReviewPrompted(state, NOW + REVIEW_COOLDOWN_MS, "1.0.2");
    expect(state.promptsForVersion).toBe(2);
    expect(isReviewEligible(state, NOW + REVIEW_COOLDOWN_MS * 3, "1.0.2")).toBe(false);
    const next = normalizeReviewState(state, "1.0.3");
    expect(next.promptsForVersion).toBe(0);
    expect(isReviewEligible(next, NOW + REVIEW_COOLDOWN_MS * 3, "1.0.3")).toBe(true);
  });

  it("ignora estado corrompido", () => {
    expect(normalizeReviewState("nope", "1.0.2")).toEqual(emptyReviewState("1.0.2"));
    expect(normalizeReviewState({ summarySessions: [1, "ok"], sharedClientLink: "yes" }, "1.0.2").summarySessions).toEqual(["ok"]);
  });
});
