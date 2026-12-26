// Dobra da objeção "Já pago ChatGPT ou Claude": lado a lado entre a IA genérica (CSV + prompt
// manual) e o Vyzualize (painel vivo + app + agente VYZ), com uma prévia demonstrativa montada
// com os estilos do próprio site. Continua o gancho "Um prompt gera gráfico. Não gera critério."

import { ArrowRight, Check, Minus } from "lucide-react";
import { CutReveal } from "@/components/motion/CutReveal";
import { btn } from "@/components/ui/styles";
import { VyzFace } from "@/features/marketing/demo/VyzFace";

export const OBJECTION_POINTS: { title: string; generic: string; vyz: string }[] = [
  {
    title: "Sem exportar CSV nem remontar o prompt",
    generic: "Toda segunda-feira: exportar as planilhas, subir os arquivos e explicar de novo o contexto.",
    vyz: "As contas ficam conectadas e sincronizadas. O painel já abre com o período e os números certos.",
  },
  {
    title: "Critério de engenharia de dados embutido",
    generic: "Pode somar a mesma venda de Meta e Google, misturar métricas ou inventar um ROAS.",
    vyz: "As regras que um gestor confere antes de mandar o número já estão no cálculo: cada plataforma com a sua venda, lado a lado.",
  },
  {
    title: "Resumo da manhã e alertas de rastreamento",
    generic: "Só responde quando você pergunta. Não vigia a conta de manhã nem percebe sozinho que o rastreamento falhou.",
    vyz: "O app manda por push o resumo da manhã, e o VYZ mostra no painel quando o rastreamento falha.",
  },
  {
    title: "Link white-label para o cliente",
    generic: "A resposta fica no chat. Para o cliente, você ainda precisa montar algo apresentável.",
    vyz: "Um link com a sua marca, que o cliente abre e filtra sem login, com os mesmos números que você confere.",
  },
];

const KPIS = [
  { label: "Investimento", value: "R$ 20,0 mil" },
  { label: "Receita", value: "R$ 105 mil" },
  { label: "ROAS", value: "5,23" },
  { label: "Compras", value: "412" },
];

/** Prévia: o CSV solto no chat genérico ao lado do painel vivo, do resumo no app e do agente. */
function ObjectionPreview() {
  return (
    <div className="mt-8 grid gap-4 lg:mt-12 lg:grid-cols-2">
      {/* IA genérica */}
      <figure className="flex flex-col rounded-card border border-line bg-bg p-4 sm:p-5">
        <figcaption className="flex items-center justify-between gap-3">
          <span className="text-[14px] font-semibold text-fg">IA genérica · ChatGPT ou Claude</span>
          <span className="rounded-chip border border-line px-2.5 py-0.5 text-[12px] text-fg-2">CSV + prompt manual</span>
        </figcaption>
        <div aria-hidden className="mt-4 flex flex-1 flex-col gap-3 rounded-[12px] border border-line bg-card p-3 sm:p-4">
          <div className="flex flex-wrap gap-2">
            {["meta-ads-semana.csv", "google-ads-semana.csv"].map((f) => (
              <span key={f} className="inline-flex items-center gap-1.5 rounded-chip border border-dashed border-line px-2.5 py-1 text-[12px] text-fg-2">
                <span className="size-1.5 rounded-full bg-fg-2/60" /> {f}
              </span>
            ))}
          </div>
          <p className="ml-auto max-w-[92%] rounded-[14px] rounded-br-[4px] border border-line bg-bg px-3.5 py-2 text-[13.5px] leading-relaxed text-fg-2">
            <span className="text-fg-2">›_</span> Seguem os CSVs da semana. Qual campanha teve o melhor ROAS? Some Meta e Google.
          </p>
          <div className="rounded-[12px] border border-line bg-bg p-3">
            <p className="text-[13px] leading-relaxed text-fg-2">Juntando os dois arquivos, o ROAS total ficou em…</p>
            <div className="mt-3 flex h-[72px] items-end gap-2">
              {[38, 64, 30, 52, 44].map((h, i) => (
                <span key={i} className="flex-1 rounded-t-[4px] bg-fg/15" style={{ height: `${h}%` }} />
              ))}
            </div>
            <p className="mt-3 text-[12px] leading-snug text-fg-2">Sem as regras da conta, a mesma venda pode entrar duas vezes na soma.</p>
          </div>
        </div>
        <p className="mt-3 text-[13px] text-fg-2">Um prompt gera gráfico. Não gera critério.</p>
      </figure>

      {/* Vyzualize */}
      <figure className="flex flex-col rounded-card border border-accent bg-bg p-4 sm:p-5">
        <figcaption className="flex items-center justify-between gap-3">
          <span className="text-[14px] font-semibold text-fg">Vyzualize · painel vivo + app + agente VYZ</span>
          <span className="rounded-chip border border-line px-2.5 py-0.5 text-[12px] text-fg-2">Prévia demonstrativa</span>
        </figcaption>
        <div className="mt-4 grid flex-1 gap-3 sm:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)]">
          {/* painel vivo */}
          <div className="rounded-[12px] border border-line bg-card p-3 sm:p-4">
            <div className="flex items-center justify-between gap-2">
              <p className="label-caps text-[10.5px] text-fg-2">Painel vivo · últimos 30 dias</p>
              <span className="rounded-chip bg-accent-soft px-2 py-0.5 text-[11px] font-medium text-accent">Sua marca</span>
            </div>
            <dl className="mt-3 grid grid-cols-2 gap-2">
              {KPIS.map((k) => (
                <div key={k.label} className="rounded-[10px] border border-line bg-bg px-2.5 py-2">
                  <dt className="text-[10.5px] tracking-[0.08em] text-fg-2 uppercase">{k.label}</dt>
                  <dd className="mt-0.5 text-[1.15rem] leading-none font-bold text-fg tnum">{k.value}</dd>
                </div>
              ))}
            </dl>
            <p className="mt-3 border-t border-line pt-2 text-[12px] leading-snug text-fg-2">Meta e Google lado a lado, cada um com a sua venda.</p>
            <p className="mt-2 inline-flex items-center gap-1.5 text-[12px] text-fg-2">
              <span className="size-1.5 rounded-full bg-accent" aria-hidden /> vyzualize.com.br/r/k3f9w2 · abre sem login
            </p>
          </div>

          <div className="flex flex-col gap-3">
            {/* resumo da manhã no app */}
            <div className="rounded-[12px] border border-line bg-card p-3">
              <p className="label-caps text-[10.5px] text-fg-2">App · resumo da manhã</p>
              <p className="mt-1.5 text-[13px] leading-snug font-semibold text-fg">Remarketing · Viu a demonstração</p>
              <p className="mt-0.5 text-[12.5px] leading-snug text-fg-2">
                ROAS de <strong className="font-semibold text-fg tnum">5,23</strong>, acima do equilíbrio de 2,5.
              </p>
            </div>
            {/* agente */}
            <div className="flex flex-1 flex-col rounded-[12px] border border-line bg-card p-3">
              <div className="flex items-center gap-2.5 rounded-[10px] bg-deep px-2.5 py-2 text-offwhite">
                <VyzFace size={32} />
                <div>
                  <p className="label-caps text-[10px] text-sage">Agente VYZ</p>
                  <p className="text-[12.5px] leading-tight font-semibold">Seu assistente</p>
                </div>
              </div>
              <p className="mt-2.5 text-[12.5px] leading-snug text-fg-2">
                <strong className="font-semibold text-fg">Qual campanha teve o melhor ROAS?</strong> Remarketing · Viu a demonstração, com 5,23. Meta e Google não entram somados.
              </p>
            </div>
          </div>
        </div>
      </figure>
    </div>
  );
}

export function ObjecaoIa() {
  return (
    <section id="chatgpt-claude" aria-labelledby="objecao-ia-title" className="relative border-t border-line">
      <div className="mx-auto max-w-[1360px] px-4 pt-14 pb-14 sm:px-6 sm:pt-20 sm:pb-24 lg:px-10">
        <p className="label-caps text-fg-2">Já pago ChatGPT ou Claude</p>
        <CutReveal
          as="h2"
          id="objecao-ia-title"
          className="display mt-5 max-w-[18em] text-[clamp(2rem,4.8vw,3.8rem)] text-fg"
          lines={["Já pago ChatGPT ou Claude.", <span key="a" className="text-accent">Por que usar o Vyzualize?</span>]}
        />
        <p className="mt-5 max-w-2xl text-[16px] leading-relaxed text-fg-2 sm:text-[17px]">
          A IA genérica responde bem quando recebe o arquivo e o contexto certos. O Vyzualize cuida do que vem antes e depois: os dados conectados, o critério do cálculo, o aviso da manhã e o link que o cliente abre.
        </p>

        <ObjectionPreview />

        <ul className="mt-4 grid gap-3 md:grid-cols-2">
          {OBJECTION_POINTS.map((p) => (
            <li key={p.title} className="rounded-card border border-line bg-card p-5">
              <h3 className="title text-[1.05rem] text-fg sm:text-[1.15rem]">{p.title}</h3>
              <dl className="mt-3 space-y-2.5 text-[14px] leading-relaxed">
                <div className="flex gap-2.5 text-fg-2">
                  <Minus size={16} aria-hidden className="mt-1 shrink-0" />
                  <div>
                    <dt className="sr-only">IA genérica</dt>
                    <dd><span className="font-semibold text-fg-2">IA genérica: </span>{p.generic}</dd>
                  </div>
                </div>
                <div className="flex gap-2.5 text-fg">
                  <Check size={16} aria-hidden className="mt-1 shrink-0 text-accent" />
                  <div>
                    <dt className="sr-only">Vyzualize</dt>
                    <dd><span className="font-semibold">Vyzualize: </span>{p.vyz}</dd>
                  </div>
                </div>
              </dl>
            </li>
          ))}
        </ul>

        <div className="mt-8 flex flex-wrap items-center gap-3">
          <a href="#planos" className={`${btn.primary} group`} data-track="objecao_ia" data-track-cta="ver_planos">
            Ver planos
            <ArrowRight size={18} aria-hidden className="transition-transform duration-200 group-hover:translate-x-0.5" />
          </a>
        </div>
      </div>
    </section>
  );
}
