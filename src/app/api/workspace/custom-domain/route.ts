import { randomBytes } from "node:crypto";
import { NextResponse } from "next/server";
import { dnsInstructionsFor, validateCustomDomainHostname, type CustomDomainDTO, type CustomDomainStatus } from "@/features/workspace/custom-domain";
import { authorize } from "@/server/auth/workspace";
import { logActivity } from "@/server/history/log";
import { createServerSupabase } from "@/server/supabase/server";
import { AppError } from "@/server/supabase/errors";

function toDto(row: {
  hostname: string;
  verification_token: string;
  status: string;
  verified_at: string | null;
  last_checked_at: string | null;
  last_error: string | null;
}): CustomDomainDTO {
  return {
    hostname: row.hostname,
    verificationToken: row.verification_token,
    status: (row.status === "verified" || row.status === "failed" ? row.status : "pending") as CustomDomainStatus,
    verifiedAt: row.verified_at,
    lastCheckedAt: row.last_checked_at,
    lastError: row.last_error,
  };
}

export async function GET() {
  try {
    const s = await authorize("viewer", { access: false });
    const supabase = await createServerSupabase();
    const { data, error } = await supabase
      .from("workspace_custom_domains")
      .select("hostname, verification_token, status, verified_at, last_checked_at, last_error")
      .eq("workspace_id", s.workspace.id)
      .maybeSingle();
    if (error) return NextResponse.json({ ok: false, error: "Não foi possível carregar o domínio." }, { status: 500 });
    const domain = data ? toDto(data) : null;
    return NextResponse.json({
      ok: true,
      domain,
      instructions: domain ? dnsInstructionsFor(domain.hostname, domain.verificationToken) : null,
    });
  } catch (err) {
    if (err instanceof AppError) return NextResponse.json({ ok: false, error: err.message }, { status: err.code === "auth:unauthenticated" ? 401 : 403 });
    return NextResponse.json({ ok: false, error: "Erro inesperado." }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const s = await authorize("admin");
    if (!s.access.hasAccess || !s.access.entitlements?.whiteLabel) {
      return NextResponse.json({ ok: false, error: "Domínio próprio está disponível em planos ativos com White-Label." }, { status: 403 });
    }
    const body = (await request.json().catch(() => ({}))) as { hostname?: string };
    const checked = validateCustomDomainHostname(body.hostname);
    if (!checked.ok) return NextResponse.json({ ok: false, error: checked.error }, { status: 400 });

    const supabase = await createServerSupabase();
    const { data: existing } = await supabase
      .from("workspace_custom_domains")
      .select("hostname, verification_token")
      .eq("workspace_id", s.workspace.id)
      .maybeSingle();

    const sameHost = existing?.hostname === checked.hostname;
    const verificationToken = sameHost && existing?.verification_token ? existing.verification_token : randomBytes(12).toString("hex");

    const { data, error } = await supabase
      .from("workspace_custom_domains")
      .upsert(
        {
          workspace_id: s.workspace.id,
          hostname: checked.hostname,
          verification_token: verificationToken,
          status: "pending",
          verified_at: null,
          last_error: null,
        },
        { onConflict: "workspace_id" },
      )
      .select("hostname, verification_token, status, verified_at, last_checked_at, last_error")
      .single();

    if (error || !data) {
      const duplicate = error?.code === "23505";
      return NextResponse.json(
        { ok: false, error: duplicate ? "Este domínio já está vinculado a outro workspace." : "Não foi possível salvar o domínio." },
        { status: duplicate ? 409 : 500 },
      );
    }

    await logActivity({
      workspaceId: s.workspace.id,
      actorId: s.user.id,
      event: "workspace.custom_domain_saved",
      entityType: "workspace",
      entityId: s.workspace.id,
      metadata: { hostname: data.hostname },
    });

    const domain = toDto(data);
    return NextResponse.json({
      ok: true,
      domain,
      instructions: dnsInstructionsFor(domain.hostname, domain.verificationToken),
    });
  } catch (err) {
    if (err instanceof AppError) return NextResponse.json({ ok: false, error: err.message }, { status: err.code === "auth:unauthenticated" ? 401 : 403 });
    return NextResponse.json({ ok: false, error: "Erro inesperado." }, { status: 500 });
  }
}

export async function DELETE() {
  try {
    const s = await authorize("admin", { access: false });
    const supabase = await createServerSupabase();
    const { error } = await supabase.from("workspace_custom_domains").delete().eq("workspace_id", s.workspace.id);
    if (error) return NextResponse.json({ ok: false, error: "Não foi possível remover o domínio." }, { status: 500 });
    await logActivity({
      workspaceId: s.workspace.id,
      actorId: s.user.id,
      event: "workspace.custom_domain_removed",
      entityType: "workspace",
      entityId: s.workspace.id,
    });
    return NextResponse.json({ ok: true });
  } catch (err) {
    if (err instanceof AppError) return NextResponse.json({ ok: false, error: err.message }, { status: err.code === "auth:unauthenticated" ? 401 : 403 });
    return NextResponse.json({ ok: false, error: "Erro inesperado." }, { status: 500 });
  }
}
