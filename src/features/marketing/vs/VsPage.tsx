// Página comparativa (/vs/...): hero, tabela, "quando escolher", FAQ e links cruzados.
// Mesma identidade do site: site-tone, display, label-caps, cartões rounded-card com border-line.

import { ArrowRight, Check } from "lucide-react";
import Link from "next/link";
import { Wordmark } from "@/components/brand/Wordmark";
import { btn } from "@/components/ui/styles";
import { ThemeToggle } from "@/components/ui/ThemeToggle";
import { WhatsAppIcon } from "@/components/ui/WhatsAppIcon";
import { Footer } from "@/features/marketing/sections/Footer";
import { SITE_ORIGIN } from "@/lib/site";
import { MSG_SPECIALIST, waLink } from "@/lib/whatsapp";
import { VS_PAGES, VS_SLUGS, vsJsonLd, vsPath, type VsPageData } from "./data";

function VsHeader() {
  return (
    <header className="border-b border-line">
      <nav aria-label="Principal" className="mx-auto flex h-16 max-w-[1360px] items-center justify-between gap-4 px-4 sm:px-6 lg:px-10">
        <Link href="/" aria-label="VYZ, voltar ao site" className="block w-[72px] shrink-0">
          <Wordmark decorative />
        </Link>
        <div className="flex items-center gap-2">
          <Link href="/#planos" className="inline-flex h-9 items-center rounded-control px-3 text-sm font-medium text-fg-2 transition-colors hover:text-fg">
            Planos
          </Link>
          <Link href="/entrar" className="hidden h-9 items-center rounded-control px-3 text-sm font-medium text-fg-2 transition-colors hover:text-fg sm:inline-flex">
            Entrar
          </Link>
          <ThemeToggle className="size-10" />
        </div>
      </nav>
    </header>
  );
}

function ChoiceList({ items }: { items: string[] }) {
  return (
    <ul className="mt-5 space-y-3">
      {items.map((item) => (
        <li key={item} className="flex gap-3 text-[15px] leading-relaxed text-fg-2">
          <Check size={18} aria-hidden className="mt-1 shrink-0 text-accent" />
          <span>{item}</span>
        </li>
      ))}
    </ul>
  );
}

export function VsPage({ page }: { page: VsPageData }) {
  const others = VS_SLUGS.filter((s) => s !== page.slug).map((s) => VS_PAGES[s]);
  return (
    <div className="site-tone flex min-h-dvh flex-col bg-bg">
      <VsHeader />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(vsJsonLd(page, SITE_ORIGIN)).replace(/</g, "\\u003c") }} />
      <main id="conteudo" className="flex-1">
        {/* Hero */}
        <section aria-labelledby="vs-title" className="mx-auto max-w-[1360px] px-4 pt-10 pb-12 sm:px-6 sm:pt-16 sm:pb-16 lg:px-10 lg:pt-20">
          <nav aria-label="Você está em" className="text-[13px] text-fg-2">
            <ol className="flex flex-wrap items-center gap-2">
              <li>
                <Link href="/" className="transition-colors hover:text-accent">Início</Link>
              </li>
              <li aria-hidden>/</li>
              <li aria-current="page" className="text-fg">{page.linkLabel}</li>
            </ol>
          </nav>
          <p className="label-caps mt-8 text-fg-2">{page.eyebrow}</p>
          <h1 id="vs-title" className="display mt-5 max-w-[16em] text-[clamp(2.3rem,6vw,5rem)] text-fg">
            {page.headline[0]} <span className="text-accent">{page.headline[1]}</span>
          </h1>
          <p className="mt-6 max-w-3xl text-[16px] leading-relaxed text-fg-2 sm:text-[18px]">{page.lead}</p>
          <div className="mt-8 flex flex-wrap items-center gap-3">
            <Link href="/#planos" className={`${btn.primary} group`} data-track="vs_cta" data-track-cta="ver_planos">
              Ver planos
              <ArrowRight size={18} aria-hidden className="transition-transform duration-200 group-hover:translate-x-0.5" />
            </Link>
            <a href={waLink(MSG_SPECIALIST)} target="_blank" rel="noopener noreferrer" className={btn.secondary} data-track="whatsapp_click" data-track-origem="comparativo">
              <WhatsAppIcon size={17} /> Falar com um especialista
            </a>
          </div>
        </section>

        {/* Tabela */}
        <section aria-labelledby="vs-tabela" className="border-t border-line bg-card">
          <div className="mx-auto max-w-[1360px] px-4 py-14 sm:px-6 sm:py-20 lg:px-10">
            <p className="label-caps text-fg-2">Lado a lado</p>
            <h2 id="vs-tabela" className="display mt-4 text-[clamp(1.9rem,4.2vw,3.2rem)] text-fg">
              {page.tableCaption}
            </h2>
            {/* no celular, um cartão por critério: a tabela de três colunas ficaria cortada */}
            <ul className="mt-8 space-y-3 md:hidden">
              {page.rows.map((row) => (
                <li key={row.criterion} className="rounded-card border border-line bg-bg p-4">
                  <p className="text-[15px] font-semibold text-fg">{row.criterion}</p>
                  <dl className="mt-3 space-y-3 text-[14.5px] leading-relaxed">
                    <div className="rounded-[10px] border border-accent/60 bg-card px-3 py-2.5">
                      <dt className="text-[12px] font-semibold text-accent">Vyzualize</dt>
                      <dd className="mt-1 text-fg">{row.vyz}</dd>
                    </div>
                    <div className="px-3">
                      <dt className="text-[12px] font-semibold text-fg">{page.competitor}</dt>
                      <dd className="mt-1 text-fg-2">{row.other}</dd>
                    </div>
                  </dl>
                </li>
              ))}
            </ul>
            <div className="mt-8 hidden overflow-x-auto rounded-card border border-line bg-bg md:block">
              <table className="w-full min-w-[680px] border-collapse text-left text-[14.5px] leading-relaxed">
                <caption className="sr-only">{page.tableCaption}</caption>
                <thead>
                  <tr className="border-b border-line">
                    <th scope="col" className="w-[18%] px-4 py-4 text-[13px] font-semibold text-fg-2 sm:px-6">Critério</th>
                    <th scope="col" className="w-[41%] px-4 py-4 text-[15px] font-semibold text-accent sm:px-6">Vyzualize</th>
                    <th scope="col" className="w-[41%] px-4 py-4 text-[15px] font-semibold text-fg sm:px-6">{page.competitor}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {page.rows.map((row) => (
                    <tr key={row.criterion} className="align-top">
                      <th scope="row" className="px-4 py-4 font-semibold text-fg sm:px-6">{row.criterion}</th>
                      <td className="px-4 py-4 text-fg sm:px-6">{row.vyz}</td>
                      <td className="px-4 py-4 text-fg-2 sm:px-6">{row.other}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="mt-4 text-[13px] leading-relaxed text-fg-2">{page.priceNote}</p>
          </div>
        </section>

        {/* Quando escolher */}
        <section aria-labelledby="vs-quando" className="border-t border-line">
          <div className="mx-auto max-w-[1360px] px-4 py-14 sm:px-6 sm:py-20 lg:px-10">
            <p className="label-caps text-fg-2">Com transparência</p>
            <h2 id="vs-quando" className="display mt-4 text-[clamp(1.9rem,4.2vw,3.2rem)] text-fg">
              Qual faz mais sentido <span className="text-accent">para você.</span>
            </h2>
            <div className="mt-8 grid gap-4 lg:grid-cols-2">
              <article className="rounded-card border border-accent bg-card p-5 sm:p-7">
                <h3 className="title text-[1.2rem] text-fg sm:text-[1.4rem]">Quando escolher o Vyzualize</h3>
                <ChoiceList items={page.chooseVyz} />
              </article>
              <article className="rounded-card border border-line bg-card p-5 sm:p-7">
                <h3 className="title text-[1.2rem] text-fg sm:text-[1.4rem]">{page.chooseOtherTitle}</h3>
                <ChoiceList items={page.chooseOther} />
              </article>
            </div>
          </div>
        </section>

        {/* FAQ */}
        <section aria-labelledby="vs-faq" className="border-t border-line bg-card">
          <div className="mx-auto max-w-[1360px] px-4 py-14 sm:px-6 sm:py-20 lg:px-10">
            <p className="label-caps text-fg-2">Perguntas</p>
            <h2 id="vs-faq" className="display mt-4 text-[clamp(1.9rem,4.2vw,3.2rem)] text-fg">
              Dúvidas sobre <span className="text-accent">{page.linkLabel}.</span>
            </h2>
            <div className="mt-8 max-w-4xl divide-y divide-line rounded-card border border-line bg-bg">
              {page.faq.map((f) => (
                <details key={f.q} className="group px-5 py-1">
                  <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-4 py-2.5 text-[16px] font-semibold text-fg outline-none focus-visible:ring-2 focus-visible:ring-accent [&::-webkit-details-marker]:hidden">
                    {f.q}
                    <span aria-hidden className="text-xl leading-none text-fg-2 transition-transform group-open:rotate-45">+</span>
                  </summary>
                  <p className="max-w-3xl pb-4 text-[15px] leading-relaxed text-fg-2">{f.a}</p>
                </details>
              ))}
            </div>
          </div>
        </section>

        {/* Outros comparativos + CTA */}
        <section aria-labelledby="vs-outros" className="border-t border-line">
          <div className="mx-auto max-w-[1360px] px-4 py-14 sm:px-6 sm:py-20 lg:px-10">
            <p className="label-caps text-fg-2">Outros comparativos</p>
            <h2 id="vs-outros" className="display mt-4 text-[clamp(1.7rem,3.6vw,2.6rem)] text-fg">Compare também</h2>
            <ul className="mt-6 grid gap-3 sm:grid-cols-2">
              {others.map((o) => (
                <li key={o.slug}>
                  <Link href={vsPath(o.slug)} className="group flex items-center justify-between gap-4 rounded-card border border-line bg-card px-5 py-4 text-[16px] font-semibold text-fg transition-colors hover:border-accent">
                    {o.linkLabel}
                    <ArrowRight size={18} aria-hidden className="text-accent transition-transform duration-200 group-hover:translate-x-0.5" />
                  </Link>
                </li>
              ))}
            </ul>
            <div className="mt-12 rounded-card border border-line bg-card p-6 sm:p-10">
              <h2 className="display max-w-[16em] text-[clamp(1.9rem,4.4vw,3.4rem)] text-fg">
                O próximo relatório <span className="text-accent">já pode ser um link.</span>
              </h2>
              <p className="mt-4 max-w-xl text-[16px] leading-relaxed text-fg-2">Conecte as contas, escolha o modelo e mande ao cliente um dashboard que ele entende.</p>
              <div className="mt-7 flex flex-wrap items-center gap-3">
                <Link href="/#planos" className={`${btn.primary} group`} data-track="vs_cta" data-track-cta="ver_planos_final">
                  Ver planos
                  <ArrowRight size={18} aria-hidden className="transition-transform duration-200 group-hover:translate-x-0.5" />
                </Link>
                <Link href="/criar-conta" className={btn.secondary}>Criar conta</Link>
              </div>
            </div>
          </div>
        </section>
      </main>
      <Footer />
    </div>
  );
}
