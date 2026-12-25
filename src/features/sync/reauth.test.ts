import { describe, expect, it } from "vitest";
import {
  CONSECUTIVE_403_PAUSE_THRESHOLD,
  decide403PauseScope,
  describeReconnectReason,
  isPermissionDeniedError,
  shouldPauseAfterConsecutive403,
} from "./reauth";

describe("classificação de erro HTTP 403 e pausa automática no sync", () => {
  it("reconhece HTTP 403, PERMISSION_DENIED e mensagens de permissão, mas não confunde com rate limit", () => {
    expect(isPermissionDeniedError("GA4: relatório diário: HTTP 403 code=403 status=PERMISSION_DENIED")).toBe(true);
    expect(isPermissionDeniedError("Sem permissão (HTTP 403): o login conectado não tem mais acesso")).toBe(true);
    expect(isPermissionDeniedError("Google Ads: invalid_grant")).toBe(true);
    expect(isPermissionDeniedError("GA4: relatório: HTTP 403 status=RESOURCE_EXHAUSTED")).toBe(false);
    expect(isPermissionDeniedError("HTTP 429 TOO_MANY_REQUESTS")).toBe(false);
    expect(isPermissionDeniedError("Tempo esgotado")).toBe(false);
    expect(isPermissionDeniedError(null)).toBe(false);
  });

  it("só pausa após 3 falhas consecutivas de permissão (HTTP 403)", () => {
    expect(CONSECUTIVE_403_PAUSE_THRESHOLD).toBe(3);
    expect(
      shouldPauseAfterConsecutive403([
        { status: "failed", error: "Sem permissão (HTTP 403)" },
        { status: "failed", error: "Sem permissão (HTTP 403)" },
      ]),
    ).toBe(false);

    expect(
      shouldPauseAfterConsecutive403([
        { status: "failed", error: "Sem permissão (HTTP 403)" },
        { status: "failed", error: "GA4: HTTP 403 PERMISSION_DENIED" },
        { status: "failed", error: "Sem permissão (HTTP 403)" },
      ]),
    ).toBe(true);

    expect(
      shouldPauseAfterConsecutive403([
        { status: "failed", error: "Sem permissão (HTTP 403)" },
        { status: "succeeded", error: null },
        { status: "failed", error: "Sem permissão (HTTP 403)" },
      ]),
    ).toBe(false);

    expect(
      shouldPauseAfterConsecutive403([
        { status: "failed", error: "Sem permissão (HTTP 403)" },
        { status: "failed", error: "Tempo esgotado" },
        { status: "failed", error: "Sem permissão (HTTP 403)" },
      ]),
    ).toBe(false);
  });

  it("pausa só a conta/propriedade quando há outras contas saudáveis no mesmo login (ex.: GA4 multi-propriedade)", () => {
    const scopeMulti = decide403PauseScope(
      [
        { id: "camarote", isEnabled: true, status: "active", hasPermissionError: true },
        { id: "farol", isEnabled: true, status: "active", hasPermissionError: false },
        { id: "vyz", isEnabled: true, status: "active", hasPermissionError: false },
      ],
      "camarote",
    );
    expect(scopeMulti).toBe("account");

    // Se todas as contas da conexão estão com erro de permissão ou não há irmãs ativas, pausa a conexão inteira
    expect(
      decide403PauseScope(
        [
          { id: "camarote", isEnabled: true, status: "active", hasPermissionError: true },
          { id: "outra", isEnabled: true, status: "active", hasPermissionError: true },
        ],
        "camarote",
      ),
    ).toBe("connection");

    expect(
      decide403PauseScope([{ id: "unica", isEnabled: true, status: "active", hasPermissionError: true }], "unica"),
    ).toBe("connection");
  });

  it("gera orientação didática em português simples para expired, revoked e HTTP 403", () => {
    expect(describeReconnectReason({ status: "active", lastError: null })).toBeNull();

    const expired = describeReconnectReason({ status: "expired", lastError: null });
    expect(expired?.title).toBe("Acesso expirado");
    expect(expired?.actionLabel).toBe("Reconectar em 1 clique");

    const forbidden = describeReconnectReason({
      status: "active",
      lastError: null,
      hasPermissionError: true,
    });
    expect(forbidden?.title).toContain("HTTP 403");
    expect(forbidden?.probableCause).toContain("permissão foi revogada");
    expect(forbidden?.actionLabel).toBe("Reconectar em 1 clique");
  });
});
