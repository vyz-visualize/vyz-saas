// Moldura da página pública do link (/r/<token>): só leitura, sem o painel,
// com a marca do cliente no Personalizado. E as mensagens de link inválido,
// expirado ou revogado (sem dizer qual dashboard era).

import type { ReactNode } from "react";
import { brandVars } from "@/features/dashboards/brand";
import { brandInitials } from "@/features/workspace/whitelabel";
import { DASHBOARD_CREDIT } from "@/features/dashboards/logo";

export type ShareBrand = { name?: string | null; color: string | null; logoUrl: string | null; hideVyz: boolean };

/**
 * Moldura do link. `bleed`: o dashboard ocupa a tela toda, de ponta a ponta, e traz a logo e o
 * rodapé dentro dele (DashboardBody com fullScreen). Sem isso (mensagens e modelos antigos), a
 * página tem margem, a logo em cima e o rodapé embaixo.
 */
export function PublicShell({ brand, note, bleed, children }: { brand?: ShareBrand; note?: string; bleed?: boolean; children: ReactNode }) {
  if (bleed) {
    return (
      <div data-public-screen style={brandVars(brand?.color)} className="min-h-dvh bg-bg text-fg">
        <main>{children}</main>
      </div>
    );
  }
  return (
    <div style={brandVars(brand?.color)} className="min-h-dvh bg-bg text-fg">
      <div className="px-4 py-6 sm:px-6">
        {brand?.logoUrl ? (
          <div className="mb-5">
            {/* eslint-disable-next-line @next/next/no-img-element -- logo do cliente (Storage público), tamanho livre */}
            <img src={brand.logoUrl} alt={brand.name ? `Logo de ${brand.name}` : "Logo"} className="h-8 w-auto max-w-[160px] object-contain" />
          </div>
        ) : brand?.name ? (
          <div className="mb-5 flex items-center gap-2.5">
            <span
              aria-hidden
              className="inline-flex size-8 shrink-0 items-center justify-center rounded-control text-[12px] font-bold text-white"
              style={{ background: brand.color || "#4B5320" }}
            >
              {brandInitials(brand.name)}
            </span>
            <span className="text-[15px] font-bold tracking-[-0.015em] text-fg">{brand.name}</span>
          </div>
        ) : null}
        <main>{children}</main>
        <footer className="mt-10 flex flex-wrap items-center justify-between gap-2 border-t border-line pt-4 text-[12px] text-fg-2">
          <span>{note ?? "Somente leitura"}</span>
          {!brand?.hideVyz && <span>{DASHBOARD_CREDIT}</span>}
        </footer>
      </div>
    </div>
  );
}

const MESSAGES = {
  invalid: { title: "Link não encontrado", text: "O endereço está incompleto ou não existe mais. Peça um link novo para quem compartilhou." },
  expired: { title: "Link expirado", text: "Este link passou da validade. Peça um link novo para quem compartilhou." },
  revoked: { title: "Link desativado", text: "Quem compartilhou desativou este link. Peça um novo, se precisar." },
  unavailable: { title: "Dashboard indisponível", text: "Este dashboard não está disponível agora. Tente mais tarde ou fale com quem compartilhou." },
  rate_limited: { title: "Muitos acessos seguidos", text: "Espere um minuto e abra o link de novo." },
  // sem conta ligada o dashboard só teria dados de exemplo: o link não mostra número nenhum
  sample: { title: "Dashboard ainda sem contas", text: "Os números aparecem aqui assim que quem compartilhou ligar as contas de anúncio a este dashboard." },
} as const;

export type ShareProblem = keyof typeof MESSAGES;

export function ShareMessage({ kind }: { kind: ShareProblem }) {
  const m = MESSAGES[kind];
  return (
    <PublicShell>
      <div className="mx-auto max-w-[1280px] rounded-card border border-dashed border-line px-6 py-14 text-center">
        <h1 className="title text-2xl">{m.title}</h1>
        <p className="mx-auto mt-2 max-w-md text-fg-2">{m.text}</p>
      </div>
    </PublicShell>
  );
}
