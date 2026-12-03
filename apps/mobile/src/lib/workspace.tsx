// Quem está logado, qual organização está aberta e em que visão o app roda,
// compartilhado por todas as telas.
//   parceiro: quem contrata o VYZ (tem organização): tudo.
//   cliente:  recebeu dashboards de um parceiro e não tem organização: só eles.
// Trocar de organização grava o padrão no perfil (vale também no site).

import type { MeResponse, SharedDashboard } from "@vyz/shared";
import { createContext, use, useCallback, useEffect, useState, type ReactNode } from "react";
import { api } from "./api";

type Ws = MeResponse["workspaces"][number];

export type AppMode = "partner" | "client";

type State = {
  me: MeResponse | null;
  workspace: Ws | null;
  /** Visão do app. null enquanto não se sabe quem entrou. */
  mode: AppMode | null;
  /** Dashboards que um parceiro compartilhou com este login. */
  shared: SharedDashboard[];
  /** Pode criar, compartilhar e mexer (editor para cima, com plano ativo). */
  canEdit: boolean;
  error: string | null;
  refresh(): Promise<void>;
  switchTo(id: string): Promise<void>;
};

const Ctx = createContext<State | null>(null);

export function WorkspaceProvider({ children }: { children: ReactNode }) {
  const [me, setMe] = useState<MeResponse | null>(null);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    try {
      setMe(await api<MeResponse>("/me"));
      setError(null);
    } catch (err) {
      setError((err as Error).message);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const switchTo = useCallback(async (id: string) => {
    setMe((m) => (m ? { ...m, defaultWorkspaceId: id } : m));
    await api("/me", { method: "PATCH", body: JSON.stringify({ defaultWorkspaceId: id }) }).catch(() => {});
  }, []);

  const workspace = me?.workspaces.find((w) => w.id === me.defaultWorkspaceId) ?? me?.workspaces[0] ?? null;
  const shared = me?.shared ?? [];
  const mode: AppMode | null = !me ? null : me.workspaces.length === 0 && shared.length > 0 ? "client" : "partner";
  const canEdit = !!workspace && workspace.role !== "viewer" && workspace.hasAccess;
  return <Ctx value={{ me, workspace, mode, shared, canEdit, error, refresh, switchTo }}>{children}</Ctx>;
}

export function useWorkspace(): State {
  const s = use(Ctx);
  if (!s) throw new Error("useWorkspace precisa do WorkspaceProvider");
  return s;
}
