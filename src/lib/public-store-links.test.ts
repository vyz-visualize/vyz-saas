import { describe, expect, it } from "vitest";
import { APP_STORE_URL, PLAY_STORE_URL } from "./public-store-links";

describe("links das lojas no site", () => {
  it("apontam para as fichas públicas verificadas do Vyzualize", () => {
    expect(APP_STORE_URL).toBe("https://apps.apple.com/br/app/vyzualize/id6831678959");
    expect(PLAY_STORE_URL).toBe("https://play.google.com/store/apps/details?id=app.vyz.painel");
  });
});
