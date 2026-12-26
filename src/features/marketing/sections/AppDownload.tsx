// Dobra do aplicativo: links oficiais da App Store e do Google Play, logo depois dos planos
// (que já citam "App para iOS e Android").

import { CutReveal } from "@/components/motion/CutReveal";
import { StoreBadges } from "@/features/marketing/StoreBadges";

export function AppDownload() {
  return (
    <section id="aplicativo" aria-labelledby="aplicativo-title" className="relative border-t border-line">
      <div className="mx-auto flex max-w-[1360px] flex-col gap-8 px-4 py-14 sm:px-6 sm:py-16 lg:flex-row lg:items-center lg:justify-between lg:gap-12 lg:px-10 lg:py-20">
        <div className="max-w-xl">
          <p className="label-caps text-fg-2">Aplicativo</p>
          <CutReveal
            as="h2"
            id="aplicativo-title"
            className="display mt-4 text-[clamp(2rem,5vw,3.4rem)] text-fg"
            lines={["O painel vivo", <span key="bolso" className="text-accent">no seu bolso.</span>]}
          />
          <p className="mt-4 text-[16px] leading-relaxed text-fg-2 sm:text-[17px]">
            Baixe o app Vyzualize para iPhone e Android. O resumo da manhã chega por push, e o painel e o agente VYZ ficam no celular.
          </p>
        </div>
        <StoreBadges className="lg:justify-end" />
      </div>
    </section>
  );
}
