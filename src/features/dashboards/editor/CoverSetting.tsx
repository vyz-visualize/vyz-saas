"use client";

// Imagem de fundo dos visuais com capa (Fachada), no editor do dashboard: a mesma janela que
// abre na capa ("Trocar imagem de fundo"), com as mesmas ações do servidor. Grava na hora,
// como as logos: não depende do Salvar do editor.

import { ImagePlus } from "lucide-react";
import { useMemo, useState } from "react";
import { btn } from "@/components/ui/styles";
import { saveDashboardCover, uploadDashboardCover } from "@/server/dashboards/cover-actions";
import { COVER_HINT, type DashboardCover } from "../cover";
import { CoverDialog } from "../skins/fachada/CoverPanel";
import { useDashboardCover, type CoverHost } from "../useDashboardCover";

export function CoverSetting({ dashboardId, initial }: { dashboardId: string; initial: DashboardCover }) {
  const [open, setOpen] = useState(false);
  const [today] = useState(() => new Date().toISOString().slice(0, 10));
  const host = useMemo<CoverHost>(
    () => ({
      save: async (c) => {
        const r = await saveDashboardCover(dashboardId, { image: c.image, fit: c.fit, address: c.address });
        return r.ok ? { ok: true } : { ok: false, error: r.error.message };
      },
      upload: async (file) => {
        const form = new FormData();
        form.set("capa", file);
        const r = await uploadDashboardCover(dashboardId, form);
        return r.ok ? { ok: true, url: r.data.url } : { ok: false, error: r.error.message };
      },
    }),
    [dashboardId],
  );
  const { cover } = useDashboardCover({ initial, editable: true, host, today });
  const { image, fit } = cover.value;
  return (
    <div className="space-y-2">
      <div className="flex items-center gap-3">
        <div className="grid size-16 shrink-0 place-items-center overflow-hidden rounded-card border border-line bg-field">
          {image ? (
            // eslint-disable-next-line @next/next/no-img-element -- imagem que a pessoa subiu (Storage), tamanho livre
            <img src={image} alt="Imagem de fundo deste dashboard" className={`size-full ${fit === "foto" ? "object-cover" : "object-contain"}`} />
          ) : (
            <span className="px-1 text-center text-[11px] leading-tight text-fg-2">imagem padrão</span>
          )}
        </div>
        <button type="button" className={btn.small} onClick={() => setOpen(true)}>
          <ImagePlus size={15} aria-hidden /> {image ? "Trocar imagem de fundo" : "Escolher imagem de fundo"}
        </button>
      </div>
      <p className="text-[12.5px] text-fg-2">{COVER_HINT}</p>
      <CoverDialog open={open} onClose={() => setOpen(false)} cover={cover} />
    </div>
  );
}
