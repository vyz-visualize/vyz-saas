// Bancada do compartilhar: só existe no `next dev` (a extensão .dev.tsx só vira rota fora de
// produção; ver pageExtensions no next.config.ts). Mostra, sem banco, o modal com a mensagem
// pronta e as telas do "ver no app". Endereço: /dev/compartilhar?tela=modal|entrar|liberar|pronto

import { notFound } from "next/navigation";
import { Suspense } from "react";
import { ShareBench } from "./harness";

export const metadata = { title: "Compartilhar (desenvolvimento)", robots: { index: false, follow: false } };

export default function Page() {
  // segunda trava: mesmo que um dia vire rota num build de produção, responde 404
  if (process.env.NODE_ENV === "production") notFound();
  return (
    <Suspense>
      <ShareBench />
    </Suspense>
  );
}
