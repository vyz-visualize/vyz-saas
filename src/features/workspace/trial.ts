// Teste grátis de quem cria a conta pela tela de login, sem comprar: 7 dias com
// os recursos do Básico, só o Meta Ads e uma conta de anúncio. No banco é uma
// assinatura com provider "trial" (supabase/migrations/20261203090000_free_trial.sql),
// que também trava plataforma e quantidade de contas. Puro: pode ir ao navegador.

import { formatDate } from "@/features/checkout/labels";
import type { ProviderId } from "@/features/integrations/providers";
import type { WorkspaceAccess } from "./session";

export const TRIAL_DAYS = 7;

/** A única plataforma que conecta durante o teste. */
export const TRIAL_PROVIDER: ProviderId = "meta";

export const TRIAL_COPY = {
  offer: `${TRIAL_DAYS} dias grátis com 1 conta do Meta Ads`,
  platform: "No teste grátis só o Meta Ads conecta. Assine para liberar as outras plataformas.",
  accounts: "No teste grátis vale 1 conta do Meta Ads. Assine para ligar mais contas.",
  locked: "Assine para conectar",
} as const;

type TrialAccess = Pick<WorkspaceAccess, "trial">;

/** O teste trava esta plataforma (todas menos o Meta Ads)? */
export const trialLocksProvider = (access: TrialAccess | null | undefined, provider: ProviderId): boolean => !!access?.trial && provider !== TRIAL_PROVIDER;

/** "até 10/12/2026" (data de fim do teste). */
export const trialEndLabel = (access: Pick<WorkspaceAccess, "currentPeriodEnd">): string => `até ${formatDate(access.currentPeriodEnd)}`;
