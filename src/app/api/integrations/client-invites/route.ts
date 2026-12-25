// GET /api/integrations/client-invites — lista links de conexão do workspace
// POST /api/integrations/client-invites — cria novo link temporário para o cliente conectar

import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { isProviderId, type ProviderId } from "@/features/integrations/providers";
import { authorize } from "@/server/auth/workspace";
import { createClientInvite, listClientInvites } from "@/server/integrations/client-invites";
import { hitRateLimit } from "@/server/security/rate-limit";
import { AppError } from "@/server/supabase/errors";

const CreateSchema = z.object({
  projectId: z.string().uuid(),
  clientName: z.string().trim().min(1).max(140),
  allowedProviders: z.array(z.string()).min(1).max(15),
  ttlDays: z.number().int().min(1).max(30).optional(),
});

export async function GET() {
  try {
    const session = await authorize("admin");
    const invites = await listClientInvites(session.workspace.id);
    return NextResponse.json({ invites });
  } catch (err) {
    if (err instanceof AppError) {
      return NextResponse.json({ error: err.message }, { status: err.code === "auth:required" ? 401 : 403 });
    }
    return NextResponse.json({ error: "Não foi possível carregar os links." }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    const session = await authorize("admin");
    if (!(await hitRateLimit("client_invite_create_user", session.user.id))) {
      return NextResponse.json({ error: "Muitos links criados em pouco tempo. Aguarde alguns minutos." }, { status: 429 });
    }
    const body = await request.json().catch(() => null);
    const parsed = CreateSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "Escolha o cliente e pelo menos uma plataforma." }, { status: 400 });
    }
    const providers = [...new Set(parsed.data.allowedProviders.filter(isProviderId))] as ProviderId[];
    if (providers.length === 0) {
      return NextResponse.json({ error: "Selecione pelo menos uma plataforma válida." }, { status: 400 });
    }

    const created = await createClientInvite({
      workspaceId: session.workspace.id,
      userId: session.user.id,
      projectId: parsed.data.projectId,
      clientName: parsed.data.clientName,
      allowedProviders: providers,
      ttlDays: parsed.data.ttlDays,
    });
    return NextResponse.json(created, { status: 201 });
  } catch (err) {
    if (err instanceof AppError) {
      const status = err.code === "auth:required" ? 401 : err.code === "not_found" ? 404 : 400;
      return NextResponse.json({ error: err.message }, { status });
    }
    return NextResponse.json({ error: "Não foi possível gerar o link agora." }, { status: 500 });
  }
}
