// @vitest-environment happy-dom

// O helper de copiar: a área de transferência quando dá; o plano B com a textarea dentro do
// diálogo aberto (fora dele, a página está inerte e a cópia saía vazia); false quando nada deu.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { copyToClipboard } from "./clipboard";

const URL_ = "https://vyzualize.com.br/r/AbCdEfGhIjKlMnOpQrStUvWxYz0123456789_-abcde";

function setClipboard(writeText: ((t: string) => Promise<void>) | undefined) {
  Object.defineProperty(navigator, "clipboard", { value: writeText ? { writeText } : undefined, configurable: true });
}

/** execCommand de mentira: guarda onde estava a textarea e o que estava selecionado. */
function fakeExec(result: boolean) {
  const seen: { parent: string | undefined; selected: string; command: string }[] = [];
  const exec = vi.fn((command: string) => {
    const ta = document.activeElement as HTMLTextAreaElement | null;
    seen.push({ command, parent: ta?.parentElement?.tagName, selected: ta ? ta.value.slice(ta.selectionStart ?? 0, ta.selectionEnd ?? 0) : "" });
    return result;
  });
  Object.defineProperty(document, "execCommand", { value: exec, configurable: true, writable: true });
  return { exec, seen };
}

let dialog: HTMLDialogElement;
let button: HTMLButtonElement;

beforeEach(() => {
  vi.spyOn(console, "warn").mockImplementation(() => {});
  dialog = document.createElement("dialog");
  dialog.setAttribute("open", "");
  button = document.createElement("button");
  dialog.appendChild(button);
  document.body.appendChild(dialog);
  button.focus();
});

afterEach(() => {
  dialog.remove();
  vi.restoreAllMocks();
});

describe("copyToClipboard", () => {
  it("caminho principal: usa a área de transferência e não precisa do plano B", async () => {
    const writeText = vi.fn(async () => {});
    setClipboard(writeText);
    const { exec } = fakeExec(true);
    await expect(copyToClipboard(URL_)).resolves.toBe(true);
    expect(writeText).toHaveBeenCalledWith(URL_);
    expect(exec).not.toHaveBeenCalled();
  });

  it("plano B: com a escrita recusada, copia pela seleção numa textarea dentro do diálogo", async () => {
    setClipboard(vi.fn(async () => Promise.reject(new DOMException("Write permission denied.", "NotAllowedError"))));
    const { seen } = fakeExec(true);
    await expect(copyToClipboard(URL_)).resolves.toBe(true);
    expect(seen).toEqual([{ command: "copy", parent: "DIALOG", selected: URL_ }]);
    // a textarea sai e o foco volta para o botão
    expect(dialog.querySelector("textarea")).toBeNull();
    expect(document.activeElement).toBe(button);
  });

  it("plano B no container pedido (a caixa do link dentro do diálogo)", async () => {
    setClipboard(undefined);
    const box = document.createElement("div");
    dialog.appendChild(box);
    const { seen } = fakeExec(true);
    await expect(copyToClipboard(URL_, box)).resolves.toBe(true);
    expect(seen[0]?.parent).toBe("DIV");
    expect(seen[0]?.selected).toBe(URL_);
  });

  it("falha: escrita recusada e execCommand sem copiar devolvem false", async () => {
    setClipboard(vi.fn(async () => Promise.reject(new Error("negado"))));
    fakeExec(false);
    await expect(copyToClipboard(URL_)).resolves.toBe(false);
    expect(console.warn).toHaveBeenCalled();
  });

  it("falha: execCommand que explode também devolve false, sem deixar a textarea", async () => {
    setClipboard(undefined);
    Object.defineProperty(document, "execCommand", {
      value: () => {
        throw new Error("sem suporte");
      },
      configurable: true,
      writable: true,
    });
    await expect(copyToClipboard(URL_)).resolves.toBe(false);
    expect(document.querySelector("textarea")).toBeNull();
  });

  it("texto vazio: nada a copiar", async () => {
    const writeText = vi.fn(async () => {});
    setClipboard(writeText);
    await expect(copyToClipboard("")).resolves.toBe(false);
    expect(writeText).not.toHaveBeenCalled();
  });
});
