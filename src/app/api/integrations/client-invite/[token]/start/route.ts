// GET /api/integrations/client-invite/[token]/start?provider=meta
// Inicia o OAuth a partir de um Link de Conexão do Cliente, sem exigir login no Vyzualize.

import type { NextRequest } from "next/server";
import { isProviderId } from "@/features/integrations/providers";
import { startClientInviteOAuth } from "@/server/integrations/client-invites";
import { oauthRedirect } from "@/server/integrations/flow";

export async function GET(request: NextRequest, ctx: RouteContext<"/api/integrations/client-invite/[token]/start">) {
  const { token } = await ctx.params;
  const provider = request.nextUrl.searchParams.get("provider");
  if (!isProviderId(provider)) return new Response("Provedor inválido.", { status: 400 });
  return oauthRedirect(await startClientInviteOAuth(token, provider));
}
