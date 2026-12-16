// O dashboard do link do cliente (/r/<token>) com números reais: a contagem da visita, a moldura
// pública e o dashboard em tela toda. Separado da página para o teste renderizar exatamente o que
// o cliente recebe, em cada visual (PublicDashboard.test.ts).

import type { ComponentProps } from "react";
import type { Coverage } from "@/features/dashboards/CoverageNotice";
import { CoverageNotice } from "@/features/dashboards/CoverageNotice";
import { SampleDashboard } from "@/features/dashboards/SampleDashboard";
import { PublicShell } from "./SharedDashboard";
import type { ShareBrand } from "./SharedDashboard";
import { VisitTracker } from "./VisitTracker";

type Props = {
  token: string;
  shell: { brand?: ShareBrand; note: string };
  coverage?: Coverage;
} & Omit<ComponentProps<typeof SampleDashboard>, "fullScreen">;

export function PublicSampleDashboard({ token, shell, coverage, ...dashboard }: Props) {
  return (
    <VisitTracker token={token}>
      {/* o dashboard ocupa a tela toda, como no painel; a logo e o rodapé (aviso de só leitura e o crédito) vão dentro dele */}
      <PublicShell brand={shell.brand} note={shell.note} bleed>
        <CoverageNotice coverage={coverage} />
        <SampleDashboard {...dashboard} fullScreen />
      </PublicShell>
    </VisitTracker>
  );
}
