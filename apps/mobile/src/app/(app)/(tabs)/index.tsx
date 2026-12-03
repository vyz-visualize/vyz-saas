// Início: a tela muda com quem entrou. O parceiro (quem contrata o VYZ) vê a
// carteira inteira; o cliente de um parceiro vê os dashboards que recebeu.

import { useWorkspace } from "@/lib/workspace";
import { HomeClient } from "@/screens/HomeClient";
import { HomePartner } from "@/screens/HomePartner";

export default function Home() {
  return useWorkspace().mode === "client" ? <HomeClient /> : <HomePartner />;
}
