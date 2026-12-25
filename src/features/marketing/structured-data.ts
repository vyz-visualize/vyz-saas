// Dados estruturados JSON-LD da home (Organization, SoftwareApplication e FAQPage).
// Usa exclusivamente dados reais do site (FAQ_ITEMS e tabela oficial de preços em BRL);
// nunca inclui avaliações ou notas fictícias.

import { FAQ_ITEMS } from "@/features/marketing/faq";
import { PLAN, PLAN_LABEL, type PlanId } from "@/features/pricing/pricing";
import { SITE_ORIGIN } from "@/lib/site";

const TIERS: PlanId[] = ["base", "pro", "avancado"];

export function marketingJsonLd(origin: string = SITE_ORIGIN) {
  const base = origin.replace(/\/+$/, "");
  const offers = TIERS.map((tier) => ({
    "@type": "Offer",
    name: `Plano ${PLAN_LABEL[tier]} (anual)`,
    price: (PLAN[tier].anual / 100).toFixed(2),
    priceCurrency: "BRL",
    url: `${base}/#planos`,
    availability: "https://schema.org/InStock",
  }));

  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "Organization",
        "@id": `${base}/#organization`,
        name: "VYZ · Vyzualize",
        url: `${base}/`,
        logo: `${base}/opengraph-image`,
      },
      {
        "@type": "SoftwareApplication",
        "@id": `${base}/#software`,
        name: "VYZ · Vyzualize",
        applicationCategory: "BusinessApplication",
        operatingSystem: "Web, iOS, Android",
        url: `${base}/`,
        inLanguage: "pt-BR",
        description:
          "Dashboards de marketing e tráfego pago com Meta Ads, Instagram, Google Ads, GA4 e CRMs num painel só, com white-label em todos os planos pagos, link para o cliente e PDF.",
        publisher: { "@id": `${base}/#organization` },
        offers,
      },
      {
        "@type": "FAQPage",
        "@id": `${base}/#faq`,
        mainEntity: FAQ_ITEMS.map((item) => ({
          "@type": "Question",
          name: item.q,
          acceptedAnswer: {
            "@type": "Answer",
            text: item.a,
          },
        })),
      },
    ],
  };
}
