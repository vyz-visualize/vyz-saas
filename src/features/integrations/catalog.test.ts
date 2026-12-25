import { describe, expect, it } from "vitest";
import {
  CONNECTOR_CATALOG,
  CONNECTOR_CATEGORIES,
  filterConnectors,
  inviteableProviders,
  resolveConnectorStatus,
} from "./catalog";

describe("catálogo unificado de conectores", () => {
  it("expõe as 7 categorias estratégicas (incluindo Orgânico, Negócio Local, E-commerce e E-mail Marketing)", () => {
    const ids = CONNECTOR_CATEGORIES.map((c) => c.id);
    expect(ids).toEqual(["midia", "organico", "analytics_seo", "negocio_local", "crm", "ecommerce", "email_marketing"]);
  });

  it("filtra por busca sem acento e por categoria", () => {
    const seo = filterConnectors({ query: "search console" });
    expect(seo.map((c) => c.id)).toContain("google_search_console");

    const ecom = filterConnectors({ category: "ecommerce" });
    expect(ecom.map((c) => c.id)).toEqual(expect.arrayContaining(["hotmart", "kiwify", "woocommerce", "shopify", "nuvemshop", "eduzz"]));

    const org = filterConnectors({ category: "organico" });
    expect(org.map((c) => c.id)).toEqual(expect.arrayContaining(["instagram", "facebook"]));

    const email = filterConnectors({ category: "email_marketing" });
    expect(email.map((c) => c.id)).toEqual(expect.arrayContaining(["activecampaign", "mailchimp", "klaviyo", "rd_station_marketing"]));
  });

  it("resolve corretamente os selos Conectado, OAuth 1 clique, Via Token/API e Em breve", () => {
    const meta = CONNECTOR_CATALOG.find((c) => c.id === "meta")!;
    const gsc = CONNECTOR_CATALOG.find((c) => c.id === "google_search_console")!;
    const hotmart = CONNECTOR_CATALOG.find((c) => c.id === "hotmart")!;
    const kiwify = CONNECTOR_CATALOG.find((c) => c.id === "kiwify")!;
    const gbp = CONNECTOR_CATALOG.find((c) => c.id === "google_business_profile")!;
    const woo = CONNECTOR_CATALOG.find((c) => c.id === "woocommerce")!;
    const shopify = CONNECTOR_CATALOG.find((c) => c.id === "shopify")!;
    const nuvemshop = CONNECTOR_CATALOG.find((c) => c.id === "nuvemshop")!;
    const eduzz = CONNECTOR_CATALOG.find((c) => c.id === "eduzz")!;
    const ac = CONNECTOR_CATALOG.find((c) => c.id === "activecampaign")!;
    const mc = CONNECTOR_CATALOG.find((c) => c.id === "mailchimp")!;
    const kl = CONNECTOR_CATALOG.find((c) => c.id === "klaviyo")!;

    expect(resolveConnectorStatus({ connector: meta, connected: true, loginReady: ["meta"] })).toBe("connected");
    expect(resolveConnectorStatus({ connector: meta, connected: false, loginReady: ["meta"] })).toBe("oauth_ready");
    expect(resolveConnectorStatus({ connector: gsc, connected: false, loginReady: ["search_console"] })).toBe("oauth_ready");
    expect(resolveConnectorStatus({ connector: hotmart, connected: false, loginReady: ["meta"] })).toBe("token_ready");
    expect(resolveConnectorStatus({ connector: kiwify, connected: false, loginReady: ["meta"] })).toBe("token_ready");
    expect(resolveConnectorStatus({ connector: woo, connected: false, loginReady: ["meta"] })).toBe("token_ready");
    expect(resolveConnectorStatus({ connector: shopify, connected: false, loginReady: ["meta"] })).toBe("token_ready");
    expect(resolveConnectorStatus({ connector: nuvemshop, connected: false, loginReady: ["meta"] })).toBe("token_ready");
    expect(resolveConnectorStatus({ connector: eduzz, connected: false, loginReady: ["meta"] })).toBe("token_ready");
    expect(resolveConnectorStatus({ connector: ac, connected: false, loginReady: ["meta"] })).toBe("token_ready");
    expect(resolveConnectorStatus({ connector: mc, connected: false, loginReady: ["meta"] })).toBe("token_ready");
    expect(resolveConnectorStatus({ connector: kl, connected: false, loginReady: ["meta"] })).toBe("token_ready");
    expect(resolveConnectorStatus({ connector: gbp, connected: false, loginReady: ["google_business_profile"] })).toBe("oauth_ready");
    const mercado = CONNECTOR_CATALOG.find((c) => c.id === "mercado")!;
    expect(resolveConnectorStatus({ connector: mercado, connected: false, loginReady: ["meta"] })).toBe("token_ready");
    expect(resolveConnectorStatus({ connector: mercado, connected: false, loginReady: ["mercado"] })).toBe("oauth_ready");
    const rdMkt = CONNECTOR_CATALOG.find((c) => c.id === "rd_station_marketing")!;
    expect(resolveConnectorStatus({ connector: rdMkt, connected: false, loginReady: ["rd_station_marketing"] })).toBe("oauth_ready");
    expect(resolveConnectorStatus({ connector: rdMkt, connected: false, loginReady: ["meta"] })).toBe("token_ready");
  });

  it("lista provedores elegíveis para convite de conexão do cliente", () => {
    const list = inviteableProviders(["meta", "google", "ga4", "rdstation"]);
    expect(list.some((p) => p.id === "meta" && p.hasOAuth)).toBe(true);
    expect(list.some((p) => p.id === "pipedrive" && !p.hasOAuth && p.hasToken)).toBe(true);
    expect(list.some((p) => p.id === "mercado" && p.hasToken)).toBe(true);
    expect(list.some((p) => p.id === "rd_station_marketing" && p.hasToken)).toBe(true);
  });
});
