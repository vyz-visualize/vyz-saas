// POST /api/integrations/client-invite/[token]/token
// Permite ao cliente conectar uma plataforma por token/chave de API sem login no Vyzualize.

import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { isProviderId } from "@/features/integrations/providers";
import { submitClientInviteToken } from "@/server/integrations/client-invites";
import { AppError } from "@/server/supabase/errors";

const BodySchema = z.object({
  provider: z.string(),
  fields: z.record(z.string(), z.string()),
});

export async function POST(request: NextRequest, ctx: RouteContext<"/api/integrations/client-invite/[token]/token">) {
  try {
    const { token } = await ctx.params;
    const body = await request.json().catch(() => null);
    const parsed = BodySchema.safeParse(body);
    if (!parsed.success || !isProviderId(parsed.data.provider)) {
      return NextResponse.json({ error: "Dados de conexão inválidos." }, { status: 400 });
    }
    const res = await submitClientInviteToken({
      token,
      provider: parsed.data.provider,
      fields: parsed.data.fields,
    });
    return NextResponse.json({ ok: true, accountsCount: res.accountsCount });
  } catch (err) {
    if (err instanceof AppError) {
      const status = err.code === "rate_limited" ? 429 : err.code === "not_found" ? 404 : err.code === "forbidden" ? 403 : 400;
      return NextResponse.json({ error: err.message }, { status });
    }
    return NextResponse.json({ error: "Não foi possível validar o token agora." }, { status: 500 });
  }
}
