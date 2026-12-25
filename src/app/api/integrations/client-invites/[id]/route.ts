// DELETE /api/integrations/client-invites/[id] — revoga link de conexão do cliente

import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { authorize } from "@/server/auth/workspace";
import { revokeClientInvite } from "@/server/integrations/client-invites";
import { AppError } from "@/server/supabase/errors";

export async function DELETE(_req: NextRequest, ctx: RouteContext<"/api/integrations/client-invites/[id]">) {
  try {
    const { id } = await ctx.params;
    if (!z.string().uuid().safeParse(id).success) {
      return NextResponse.json({ error: "Link inválido." }, { status: 400 });
    }
    const session = await authorize("admin");
    await revokeClientInvite(session.workspace.id, id, session.user.id);
    return NextResponse.json({ ok: true });
  } catch (err) {
    if (err instanceof AppError) {
      return NextResponse.json({ error: err.message }, { status: err.code === "auth:required" ? 401 : 403 });
    }
    return NextResponse.json({ error: "Não foi possível revogar o link." }, { status: 500 });
  }
}
