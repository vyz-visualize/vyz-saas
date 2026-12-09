import { describe, expect, it } from "vitest";
import { ga4PropertyId, googleCustomerId, isVyzServiceAccountConnection, VYZ_SA_EMAIL, VYZ_SA_SCOPE } from "./vyz-service-account";

describe("conta de serviço do VYZ", () => {
  it("lê o ID do Google Ads com ou sem hífens", () => {
    expect(googleCustomerId("123-456-7890")).toBe("1234567890");
    expect(googleCustomerId(" 123 456 7890 ")).toBe("1234567890");
    expect(googleCustomerId("12345")).toBeNull();
  });

  it("lê o ID da propriedade do GA4", () => {
    expect(ga4PropertyId("properties/412345678")).toBe("412345678");
    expect(ga4PropertyId("412345678")).toBe("412345678");
    expect(ga4PropertyId("G-ABC123")).toBeNull();
  });

  it("marca a conexão e usa o e-mail do projeto do VYZ", () => {
    expect(isVyzServiceAccountConnection(["x", VYZ_SA_SCOPE])).toBe(true);
    expect(isVyzServiceAccountConnection(["x"])).toBe(false);
    expect(VYZ_SA_EMAIL).toMatch(/@vyzualize-513214\.iam\.gserviceaccount\.com$/);
  });
});
