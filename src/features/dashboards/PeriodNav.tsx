"use client";

// Seletor de período dos dashboards com dados reais: troca o ?periodo= da URL e
// o servidor desenha de novo com o período novo (os dados vêm do cache por conta).

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useTransition } from "react";
import { PeriodPicker, rangeDays } from "@/components/ui/PeriodPicker";
import type { PeriodId } from "@/features/workspace/types";
import { dayOfIso, isoOfDay, type IsoRange } from "@/features/analytics/ranges";
import { periodQuery } from "./model";

export function PeriodNav({ period, customDays, range }: { period: PeriodId; customDays: number; /** Personalizado escolhido no calendário (?inicio=&fim=). */ range?: IsoRange | null }) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const [pending, start] = useTransition();

  function go(next: PeriodId, days: number, picked?: IsoRange) {
    const q = new URLSearchParams(params.toString());
    q.delete("periodo");
    q.delete("dias");
    q.delete("inicio");
    q.delete("fim");
    q.delete("novo");
    // o trecho de dias só vale dentro do período
    q.delete("de");
    q.delete("ate");
    const rest = q.toString();
    start(() => router.push(`${pathname}?${periodQuery({ period: next, customDays: days, range: next === "custom" ? picked : null })}${rest ? `&${rest}` : ""}`, { scroll: false }));
  }

  return (
    <div className="w-full min-w-0 @[540px]:w-60 print:hidden" aria-busy={pending}>
      <PeriodPicker
        period={period}
        range={range ? { from: dayOfIso(range.from), to: dayOfIso(range.to) } : null}
        customDays={customDays}
        maxDays={60}
        onChange={(p, r) => go(p, r ? rangeDays(r) : customDays, r ? { from: isoOfDay(r.from), to: isoOfDay(r.to) } : (range ?? undefined))}
      />
      <p className="sr-only" aria-live="polite">
        {pending ? "Carregando o período" : ""}
      </p>
    </div>
  );
}
