"use client";

import { useEffect } from "react";

// Se o dashboard quebrar dentro do app, esta tela troca a padrão do Next (em inglês e sem
// detalhe): diz o que houve em português, deixa tentar de novo e mostra a causa em letra miúda,
// para quem for ajudar saber onde olhar. O app lê data-app-error e oferece a versão simples.
export default function AppViewError({ error, retry }: { error: unknown; retry: () => void }) {
  const e = error instanceof Error ? (error as Error & { digest?: string }) : null;
  const detail = e ? [e.name && e.name !== "Error" ? e.name : "", e.message, e.digest ? `código ${e.digest}` : ""].filter(Boolean).join(" · ") : String(error);
  const where = e?.stack?.split("\n").slice(0, 4).join("\n");

  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <div data-app-view data-app-error={detail || "erro"} className="flex min-h-dvh items-center justify-center bg-bg px-6 text-center text-fg">
      <div className="w-full max-w-sm">
        <h1 className="title text-xl">Não deu para mostrar este dashboard</h1>
        <p className="mt-2 text-[14px] text-fg-2">Tente de novo. Se continuar, mande um print desta tela para o suporte.</p>
        <button type="button" onClick={retry} className="mt-5 h-10 rounded-full bg-accent px-5 text-[14px] font-semibold text-on-accent">
          Tentar de novo
        </button>
        <p className="mt-6 text-[11px] break-words text-fg-2/80 select-text">{detail}</p>
        {where && <pre className="mt-2 overflow-hidden text-left text-[10px] break-all whitespace-pre-wrap text-fg-2/60 select-text">{where}</pre>}
      </div>
    </div>
  );
}
