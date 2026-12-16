// Copiar para a área de transferência, num lugar só (botões de copiar do compartilhar).
//
// 1. navigator.clipboard.writeText, chamado logo no clique (antes de qualquer await).
// 2. Plano B, se o navegador recusar: uma textarea com o texto, selecionada e copiada com
//    execCommand("copy"). Ela entra DENTRO do diálogo aberto: com um <dialog> modal, o resto da
//    página fica inerte e uma textarea no <body> não recebe foco nem seleção (a cópia saía vazia).
// 3. Devolve true só quando copiou; false para a tela mostrar o texto para copiar à mão.

/** Onde pôr a textarea do plano B: o container pedido, o diálogo aberto do elemento em foco, o último diálogo aberto ou o body. */
function hostFor(container?: Element | null): Element {
  if (container) return container;
  const active = document.activeElement;
  return active?.closest("dialog[open]") ?? [...document.querySelectorAll("dialog[open]")].at(-1) ?? document.body;
}

/** Plano B: copia selecionando o texto numa textarea dentro do diálogo. */
export function copyWithSelection(text: string, container?: Element | null): boolean {
  if (typeof document === "undefined" || typeof document.execCommand !== "function") return false;
  const previous = document.activeElement as HTMLElement | null;
  const ta = document.createElement("textarea");
  ta.value = text;
  ta.setAttribute("readonly", "");
  ta.setAttribute("aria-hidden", "true");
  ta.tabIndex = -1;
  Object.assign(ta.style, { position: "fixed", top: "0", left: "0", width: "1px", height: "1px", padding: "0", border: "0", opacity: "0", pointerEvents: "none" });
  hostFor(container).appendChild(ta);
  let ok = false;
  try {
    ta.focus({ preventScroll: true });
    ta.select();
    ta.setSelectionRange(0, text.length);
    // a seleção precisa ser o texto: fora do foco (página inerte), execCommand "dá certo" e copia nada
    const selected = document.activeElement === ta && ta.selectionStart === 0 && ta.selectionEnd === text.length;
    ok = selected && document.execCommand("copy");
  } catch {
    ok = false;
  } finally {
    ta.remove();
    previous?.focus?.({ preventScroll: true });
  }
  return ok;
}

/**
 * Copia o texto. Chame direto no clique, sem await antes (o navegador exige o gesto).
 * `container`: o diálogo (ou um elemento dentro dele) em que está o botão.
 */
export async function copyToClipboard(text: string, container?: Element | null): Promise<boolean> {
  if (!text) return false;
  const clip = typeof navigator === "undefined" ? undefined : navigator.clipboard;
  if (clip?.writeText) {
    try {
      await clip.writeText(text);
      return true;
    } catch (e) {
      // recusado (permissão do site, página sem foco...): tenta o plano B e deixa o motivo no console
      console.warn("[vyz] copiar: a área de transferência recusou, tentando pela seleção", e);
    }
  }
  const ok = copyWithSelection(text, container);
  if (!ok) console.warn("[vyz] copiar: não deu para copiar; a tela mostra o texto para copiar à mão");
  return ok;
}
