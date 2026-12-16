"use client";

// Bancada do selo "Rastreamento" (ver page.dev.tsx): os quatro estados do selo e o painel aberto.

import { TrackingChip, TrackingPanel } from "@/features/tracking/TrackingChip";
import type { TrackingStatus } from "@/features/tracking/types";

export function Harness({ unchecked, ok, attention, problem }: { unchecked: TrackingStatus; ok: TrackingStatus; attention: TrackingStatus; problem: TrackingStatus }) {
  return (
    <main className="mx-auto max-w-4xl space-y-8 p-8">
      <section className="space-y-3">
        <h1 className="text-[20px] font-semibold">Selo &quot;Rastreamento&quot;</h1>
        <div className="flex flex-wrap items-center gap-3" data-shot="selos">
          <TrackingChip status={unchecked} />
          <TrackingChip status={ok} />
          <TrackingChip status={attention} />
          <TrackingChip status={problem} canEdit dashboard={{ id: "00000000-0000-0000-0000-000000000000", showToClient: false }} />
        </div>
      </section>
      <section className="rounded-card border border-line bg-card p-6 shadow-card" data-shot="painel">
        <h2 className="mb-4 text-[16px] font-semibold">Painel (com problema)</h2>
        <TrackingPanel status={problem} canEdit dashboard={{ id: "00000000-0000-0000-0000-000000000000", showToClient: false }} />
      </section>
      <section className="rounded-card border border-line bg-card p-6 shadow-card" data-shot="painel-nao-verificado">
        <h2 className="mb-4 text-[16px] font-semibold">Painel (antes da primeira verificação)</h2>
        <TrackingPanel status={unchecked} canEdit />
      </section>
      <section className="rounded-card border border-line bg-card p-6 shadow-card" data-shot="painel-ok">
        <h2 className="mb-4 text-[16px] font-semibold">Painel (tudo certo)</h2>
        <TrackingPanel status={ok} />
      </section>
    </main>
  );
}
