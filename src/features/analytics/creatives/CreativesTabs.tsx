"use client";

// As abas de dentro da página de Criativos: Galeria | Comparativo | Conteúdo (tabs.ts decide
// quais existem). Com os dados vindos do servidor (amostras e dashboards de uma conta só), cada
// aba é um link: o servidor manda só o que a aba precisa. Nos dashboards em que tudo já está na
// tela (onSelect), a troca é na hora e só o endereço muda.

import { GitCompareArrows, Images, LayoutGrid, Lock } from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import type { ReactNode } from "react";
import type { CreativesTab } from "../types";
import { creativesHref } from "./query";
import type { CreativeTabItem } from "./tabs";

const ICON: Record<CreativesTab, typeof Images> = { galeria: Images, comparativo: GitCompareArrows, conteudo: LayoutGrid };

type Props = {
  tabs: readonly CreativeTabItem[];
  active: CreativesTab;
  /** Troca na própria tela. Sem isso, as abas são links (o servidor responde com a aba pedida). */
  onSelect?: (tab: CreativesTab) => void;
  /** Anúncios já escolhidos: vão no link do Comparativo. */
  ads?: readonly string[];
  className?: string;
};

const item = (on: boolean) =>
  `inline-flex h-8 items-center gap-1.5 rounded-full px-3.5 text-[13px] font-medium whitespace-nowrap outline-none transition-colors focus-visible:ring-2 focus-visible:ring-accent ${on ? "bg-accent text-on-accent" : "text-fg-2 hover:bg-surface-2 hover:text-fg"}`;

function Label({ tab }: { tab: CreativeTabItem }): ReactNode {
  const Icon = ICON[tab.id];
  return (
    <>
      <Icon size={14} aria-hidden />
      {tab.label}
      {tab.locked && <Lock size={12} aria-label="recurso de outro plano" className="opacity-70" />}
    </>
  );
}

const shell = "inline-flex max-w-full items-center gap-0.5 overflow-x-auto rounded-full border border-line bg-card p-1 print:hidden";

function LinkTabs({ tabs, active, ads = [], className = "" }: Props) {
  const search = useSearchParams()?.toString() ?? "";
  return (
    <nav aria-label="Criativos" data-abas-criativos className={`${shell} ${className}`}>
      {tabs.map((t) => (
        <Link key={t.id} href={creativesHref(search, t.id, t.id === "comparativo" && !t.locked ? ads : [])} scroll={false} aria-current={active === t.id ? "page" : undefined} className={item(active === t.id)}>
          <Label tab={t} />
        </Link>
      ))}
    </nav>
  );
}

/** Uma aba só (plano sem comparativo no link compartilhado, dashboard sem orgânico): sem a barra. */
export function CreativesTabs(props: Props) {
  const { tabs, active, onSelect, className = "" } = props;
  if (tabs.length < 2) return null;
  if (!onSelect) return <LinkTabs {...props} />;
  return (
    <nav aria-label="Criativos" data-abas-criativos className={`${shell} ${className}`}>
      {tabs.map((t) => (
        <button key={t.id} type="button" aria-current={active === t.id ? "page" : undefined} onClick={() => onSelect(t.id)} className={item(active === t.id)}>
          <Label tab={t} />
        </button>
      ))}
    </nav>
  );
}
