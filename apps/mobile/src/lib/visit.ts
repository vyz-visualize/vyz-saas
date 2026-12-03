// Visita do cliente a um dashboard compartilhado: um sinal ao abrir e a cada
// 30 s com o app na frente. É o mesmo registro do link do navegador: quem
// compartilhou vê em Clientes quando a pessoa abriu e por quanto tempo. Só
// roda na visão de cliente (a equipe do parceiro não gera visita).

import * as Crypto from "expo-crypto";
import { useEffect } from "react";
import { AppState } from "react-native";
import { api } from "./api";

const EVERY = 30_000;

export function useClientVisit(dashboardId: string | undefined, enabled: boolean) {
  useEffect(() => {
    if (!dashboardId || !enabled) return;
    const visit = Crypto.randomUUID();
    let last = Date.now();
    const ping = (seconds: number) => void api(`/dashboards/${dashboardId}/visit`, { method: "POST", body: JSON.stringify({ visit, page: "visao-geral", seconds }) }).catch(() => {});
    ping(0);
    const timer = setInterval(() => {
      if (AppState.currentState !== "active") {
        last = Date.now();
        return;
      }
      const seconds = Math.min(120, Math.round((Date.now() - last) / 1000));
      last = Date.now();
      ping(seconds);
    }, EVERY);
    return () => {
      clearInterval(timer);
      if (AppState.currentState === "active") ping(Math.min(120, Math.round((Date.now() - last) / 1000)));
    };
  }, [dashboardId, enabled]);
}
