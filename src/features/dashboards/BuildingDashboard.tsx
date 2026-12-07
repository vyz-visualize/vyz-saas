"use client";

// "Gerando o dashboard": o VYZ animado, as etapas passando e a barra andando (para em 92%
// até a página nova abrir). A espera da tela do dashboard fica em DashboardLoading.

import { useEffect, useState } from "react";
import { Mascot } from "@/features/agent/Mascot";
import { DashboardLoading } from "./DashboardLoading";

const STEPS = ["Lendo o objetivo e o visual", "Ligando as contas escolhidas", "Montando as páginas", "Desenhando os gráficos", "Abrindo o dashboard"];

export function BuildingDashboard({ title = "Montando o seu dashboard", seconds = 6 }: { title?: string; seconds?: number }) {
  const [t, setT] = useState(0);
  useEffect(() => {
    const id = window.setInterval(() => setT((v) => v + 0.1), 100);
    return () => window.clearInterval(id);
  }, []);
  // anda rápido no começo e desacelera: nunca chega ao fim antes da página abrir
  const pct = Math.min(92, 100 * (1 - Math.exp(-t / (seconds / 2.2))));
  const step = Math.min(STEPS.length - 1, Math.floor((pct / 92) * STEPS.length));
  return (
    <div className="flex flex-col items-center gap-5 px-4 py-10 text-center" role="status" aria-live="polite">
      <div className="relative">
        <span aria-hidden className="absolute inset-0 -z-10 animate-ping rounded-full bg-accent/25 motion-reduce:hidden" />
        <Mascot state="thinking" size={88} />
      </div>
      <div className="space-y-1">
        <p className="title text-[19px] text-fg">{title}</p>
        <p className="text-[13.5px] text-fg-2">{STEPS[step]}…</p>
      </div>
      <div className="w-full max-w-sm space-y-1.5">
        <div className="h-2 overflow-hidden rounded-full bg-line" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(pct)}>
          <div className="h-full rounded-full bg-accent transition-[width] duration-200 ease-out" style={{ width: `${pct}%` }} />
        </div>
        <p className="text-[12px] text-fg-2 tabular-nums">{Math.round(pct)}%</p>
      </div>
    </div>
  );
}

/** A espera da página do dashboard (sessão e cadastro): a mesma tela da espera dos dados. */
export function DashboardSkeleton() {
  return <DashboardLoading />;
}
