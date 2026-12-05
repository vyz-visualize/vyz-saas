// Intenção de hover: o popup só abre quando o mouse para em cima do cartão (quem só atravessa
// a lista não vê nada piscar) e fecha na hora em que sai. Toque e caneta não abrem. Clique,
// tecla e rolagem dispensam: depois disso, só um novo "entrar" abre de novo.

export const HOVER_OPEN_DELAY = 400;

type Timers = { set: (run: () => void, ms: number) => unknown; clear: (id: unknown) => void };

export type HoverIntent = {
  enter: (pointerType: string) => void;
  leave: () => void;
  /** Clique, tecla, rolagem: fecha e cancela a espera. */
  dismiss: () => void;
};

export function createHoverIntent({
  onOpen,
  onClose,
  delay = HOVER_OPEN_DELAY,
  timers = { set: (run, ms) => setTimeout(run, ms), clear: (id) => clearTimeout(id as ReturnType<typeof setTimeout>) },
}: {
  /** Devolve false quando não abriu (celular, janela baixa demais): nada a fechar depois. */
  onOpen: () => boolean | void;
  onClose: () => void;
  delay?: number;
  timers?: Timers;
}): HoverIntent {
  let timer: unknown = null;
  let open = false;
  const stop = () => {
    if (timer !== null) timers.clear(timer);
    timer = null;
    if (open) {
      open = false;
      onClose();
    }
  };
  return {
    enter: (pointerType) => {
      if (pointerType !== "mouse" || open || timer !== null) return;
      timer = timers.set(() => {
        timer = null;
        open = onOpen() !== false;
      }, delay);
    },
    leave: stop,
    dismiss: stop,
  };
}
