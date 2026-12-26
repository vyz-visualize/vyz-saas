import { Suspense } from "react";
import { ScrollProgress } from "@/components/motion/ScrollProgress";
import { AppDownload } from "@/features/marketing/sections/AppDownload";
import { ComoFunciona } from "@/features/marketing/sections/ComoFunciona";
import { CtaFinal } from "@/features/marketing/sections/CtaFinal";
import { Diferenciais } from "@/features/marketing/sections/Diferenciais";
import { PorQueFecha } from "@/features/marketing/sections/PorQueFecha";
import { Footer } from "@/features/marketing/sections/Footer";
import { Hero } from "@/features/marketing/sections/Hero";
import { Inteligencia } from "@/features/marketing/sections/Inteligencia";
import { Intro } from "@/features/marketing/sections/Intro";
import { Navbar } from "@/features/marketing/sections/Navbar";
import { ObjecaoIa } from "@/features/marketing/sections/ObjecaoIa";
import { Perguntas } from "@/features/marketing/sections/Perguntas";
import { PorDentro } from "@/features/marketing/sections/PorDentro";
import { Planos } from "@/features/marketing/sections/Planos";
import { marketingJsonLd } from "@/features/marketing/structured-data";
import { PlanProvider } from "@/features/marketing/state/PlanProvider";
import { UrlSync } from "@/features/marketing/state/UrlSync";
import { WhatsAppFloat } from "@/features/marketing/WhatsAppFloat";

export default function Home() {
  return (
    <PlanProvider>
      {/* useSearchParams precisa de Suspense com Cache Components; o resto segue pré-renderizado */}
      <Suspense fallback={null}>
        <UrlSync />
      </Suspense>
      <a
        href="#conteudo"
        className="sr-only z-[90] rounded-control bg-accent px-4 py-2 text-on-accent focus:not-sr-only focus:fixed focus:top-3 focus:left-3"
      >
        Pular para o conteúdo
      </a>
      <Intro />
      <ScrollProgress />
      <Navbar />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(marketingJsonLd()).replace(/</g, "\\u003c") }} />
      <main id="conteudo">
        <Hero />
        {/* cada dobra numa fronteira própria: a hidratação sai fatiada, sem tarefa longa */}
        <Suspense>
          <PorDentro />
        </Suspense>
        <Diferenciais />
        <Suspense>
          <ComoFunciona />
        </Suspense>
        <Suspense>
          <PorQueFecha />
        </Suspense>
        <Suspense>
          <ObjecaoIa />
        </Suspense>
        <Suspense>
          <Inteligencia />
        </Suspense>
        <Suspense>
          <Planos />
        </Suspense>
        <AppDownload />
        <Perguntas />
        <CtaFinal />
      </main>
      <Suspense>
        <Footer />
      </Suspense>
      <WhatsAppFloat />
    </PlanProvider>
  );
}
