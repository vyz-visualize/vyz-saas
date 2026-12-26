import dns from "node:dns/promises";
import { NextResponse } from "next/server";
import { dnsInstructionsFor, evaluateDnsVerification, type CustomDomainDTO, type CustomDomainStatus } from "@/features/workspace/custom-domain";
import { authorize } from "@/server/auth/workspace";
import { logActivity } from "@/server/history/log";
import { createServerSupabase } from "@/server/supabase/server";
import { AppError } from "@/server/supabase/errors";

export const runtime = "nodejs";

export async function POST() {
  try {
    const s = await authorize("admin");
    if (!s.access.hasAccess || !s.access.entitlements?.whiteLabel) {
      return NextResponse.json({ ok: false, error: "Domínio próprio está disponível em planos ativos com White-Label." }, { status: 403 });
    }
    const supabase = await createServerSupabase();
    const { data: current, error: readErr } = await supabase
      .from("workspace_custom_domains")
      .select("hostname, verification_token, status, verified_at, last_checked_at, last_error")
      .eq("workspace_id", s.workspace.id)
      .maybeSingle();

    if (readErr) return NextResponse.json({ ok: false, error: "Não foi possível consultar o domínio." }, { status: 500 });
    if (!current) return NextResponse.json({ ok: false, error: "Cadastre um domínio antes de verificar o DNS." }, { status: 404 });

    const [cnameRecords, txtSub, txtApex] = await Promise.all([
      dns.resolveCname(current.hostname).catch(() => [] as string[]),
      dns.resolveTxt(`_vyz-verify.${current.hostname}`).catch(() => [] as string[][]),
      dns.resolveTxt(current.hostname).catch(() => [] as string[][]),
    ]);

    const evaluation = evaluateDnsVerification({
      cnameRecords,
      txtRecords: [...txtSub, ...txtApex],
      expectedToken: current.verification_token,
    });

    const now = new Date().toISOString();
    const nextStatus: CustomDomainStatus = evaluation.verified ? "verified" : "failed";

    const { data: updated, error: updErr } = await supabase
      .from("workspace_custom_domains")
      .update({
        status: nextStatus,
        verified_at: evaluation.verified ? now : null,
        last_checked_at: now,
        last_error: evaluation.error,
      })
      .eq("workspace_id", s.workspace.id)
      .select("hostname, verification_token, status, verified_at, last_checked_at, last_error")
      .single();

    if (updErr || !updated) return NextResponse.json({ ok: false, error: "Não foi possível atualizar o status do DNS." }, { status: 500 });

    await logActivity({
      workspaceId: s.workspace.id,
      actorId: s.user.id,
      event: evaluation.verified ? "workspace.custom_domain_verified" : "workspace.custom_domain_check_failed",
      entityType: "workspace",
      entityId: s.workspace.id,
      metadata: { hostname: updated.hostname, cnameOk: evaluation.cnameOk, txtOk: evaluation.txtOk },
    });

    const domain: CustomDomainDTO = {
      hostname: updated.hostname,
      verificationToken: updated.verification_token,
      status: nextStatus,
      verifiedAt: updated.verified_at,
      lastCheckedAt: updated.last_checked_at,
      lastError: updated.last_error,
    };

    return NextResponse.json({
      ok: true,
      verified: evaluation.verified,
      cnameOk: evaluation.cnameOk,
      txtOk: evaluation.txtOk,
      domain,
      instructions: dnsInstructionsFor(domain.hostname, domain.verificationToken),
    });
  } catch (err) {
    if (err instanceof AppError) return NextResponse.json({ ok: false, error: err.message }, { status: err.code === "auth:unauthenticated" ? 401 : 403 });
    return NextResponse.json({ ok: false, error: "Erro inesperado ao verificar o DNS." }, { status: 500 });
  }
}
