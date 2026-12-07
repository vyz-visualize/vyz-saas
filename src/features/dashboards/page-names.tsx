"use client";

// O nome de cada aba do dashboard, para quem desenha abas (a barra padrão e o menu de cada
// visual): o do catálogo ou, numa página personalizada, o que a pessoa deu. O dashboard
// (DashboardBody) fornece os nomes; fora dele (miniaturas, prévias) vale o do catálogo.

import { createContext, useContext } from "react";
import type { PageTitles } from "@/features/templates/custom-pages";
import type { PageId } from "@/features/templates/types";
import { pageName } from "./model";

const PageNames = createContext<PageTitles | null>(null);

export const PageNamesProvider = PageNames.Provider;

export function usePageName(): (page: PageId) => string {
  const titles = useContext(PageNames);
  return (page) => pageName(page, titles);
}
