import type { Metadata } from "next";
import { TooltipProvider } from "@/components/ui/Tooltip";

// Páginas públicas (link do dashboard e prévia de LP): sem painel e fora dos buscadores.
export const metadata: Metadata = { robots: { index: false, follow: false } };

// TooltipProvider: as dicas do dashboard (ex.: a do período, nos visuais com moldura) precisam dele;
// no painel ele vem do AppShell, que as páginas públicas não têm.
export default function PublicLayout({ children }: { children: React.ReactNode }) {
  return <TooltipProvider>{children}</TooltipProvider>;
}
