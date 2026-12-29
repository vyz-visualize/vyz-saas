// /api/webhooks/whatsapp
// GET: verificação do Meta (hub.mode=subscribe, hub.verify_token, hub.challenge).
// POST: eventos da Cloud API, só com X-Hub-Signature-256 válido.
// - Atualiza status de entrega (sent/delivered/read/failed) em whatsapp_messages e whatsapp_recipients
// - Confirma código de 6 dígitos respondido no WhatsApp por destinatários pendentes
// - Trata PARAR/SAIR e VOLTAR tanto em whatsapp_subscriptions quanto em whatsapp_recipients

import { parseReplyCommand, parseSixDigitCode } from "@/features/whatsapp/rules";
import { serverEnv } from "@/server/env";
import { createAdminSupabase } from "@/server/supabase/admin";
import { sendText } from "@/server/whatsapp/client";
import {
  recordRecipientEvent,
  recordRecipientMessage,
  verifyRecipientCodeFromWebhook,
} from "@/server/whatsapp/recipients";
import { recordOut } from "@/server/whatsapp/service";
import { isValidSignature } from "@/server/whatsapp/signature";
import { advances, parseWebhook } from "@/server/whatsapp/webhook";

const NO_STORE = { "Cache-Control": "no-store" };

export async function GET(request: Request) {
  const q = new URL(request.url).searchParams;
  const token = serverEnv().WHATSAPP_VERIFY_TOKEN;
  if (token && q.get("hub.mode") === "subscribe" && q.get("hub.verify_token") === token) {
    return new Response(q.get("hub.challenge") ?? "", { status: 200, headers: { "Content-Type": "text/plain", ...NO_STORE } });
  }
  return new Response("forbidden", { status: 403, headers: NO_STORE });
}

const STOP_REPLY = "Pronto, você não vai mais receber relatórios da VYZ por aqui. Para voltar, responda VOLTAR.";
const RESUME_REPLY = "Relatórios da VYZ reativados. Para parar a qualquer momento, responda PARAR.";

export async function POST(request: Request) {
  const raw = await request.text();
  if (!isValidSignature(raw, request.headers.get("x-hub-signature-256"), serverEnv().WHATSAPP_APP_SECRET || serverEnv().META_APP_SECRET)) {
    return Response.json({ ok: false, error: "invalid_signature" }, { status: 401, headers: NO_STORE });
  }
  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch {
    return Response.json({ ok: false, error: "invalid_json" }, { status: 400, headers: NO_STORE });
  }
  const { statuses, messages } = parseWebhook(body);
  const db = createAdminSupabase();

  for (const s of statuses) {
    const { data: row } = await db
      .from("whatsapp_messages")
      .select("id, status, recipient_id, workspace_id, phone")
      .eq("provider_message_id", s.id)
      .maybeSingle();
    if (!row || !advances(row.status, s.status)) continue;

    const now = new Date().toISOString();
    await db
      .from("whatsapp_messages")
      .update({
        status: s.status,
        delivery_status: s.status,
        provider_payload: s.raw,
        ...(s.status === "delivered" ? { delivered_at: now } : {}),
        ...(s.status === "read" ? { read_at: now } : {}),
        ...(s.status === "failed" ? { failed_at: now } : {}),
        ...(s.error ? { error: s.error } : {}),
        ...(s.errorCode ? { error_code: s.errorCode } : {}),
      })
      .eq("id", row.id);

    if (row.recipient_id) {
      await db
        .from("whatsapp_recipients")
        .update({
          last_sent_status: s.status,
          ...(s.error ? { last_error: s.error } : {}),
        })
        .eq("id", row.recipient_id);

      if (row.workspace_id) {
        await recordRecipientEvent(db, {
          workspaceId: row.workspace_id,
          recipientId: row.recipient_id,
          eventType: "delivery_updated",
          source: "webhook",
          phone: row.phone,
          details: {
            provider_message_id: s.id,
            status: s.status,
            error: s.error,
            error_code: s.errorCode,
          },
        });
      }
    }
  }

  for (const m of messages) {
    const [{ data: subs }, { data: recips }] = await Promise.all([
      db.from("whatsapp_subscriptions").select("id, workspace_id, opted_out_at").eq("phone", m.from).not("verified_at", "is", null),
      db.from("whatsapp_recipients").select("id, workspace_id, status, verified_at, opted_out_at, project_id, scope").eq("phone", m.from),
    ]);

    const subRows = subs ?? [];
    const recipRows = recips ?? [];
    const subIds = subRows.map((s) => s.id);
    const pendingRecips = recipRows.filter((r) => r.status === "pending");
    const verifiedRecips = recipRows.filter((r) => r.verified_at !== null);

    // Registro da resposta (mantendo dedup por provider_message_id)
    const inboundRows: {
      subscription_id: string | null;
      recipient_id: string | null;
      workspace_id: string | null;
      phone: string;
      direction: "in";
      kind: "resposta";
      status: "received";
      delivery_status: "received";
      triggered_by: "webhook_inbound";
      provider_message_id: string | null;
      body: string;
    }[] = [];

    const textSnippet = m.text.slice(0, 1000);
    for (const s of subRows) {
      inboundRows.push({
        subscription_id: s.id,
        recipient_id: null,
        workspace_id: s.workspace_id,
        phone: m.from,
        direction: "in",
        kind: "resposta",
        status: "received",
        delivery_status: "received",
        triggered_by: "webhook_inbound",
        provider_message_id: inboundRows.length === 0 ? m.id : null,
        body: textSnippet,
      });
    }
    for (const r of recipRows) {
      inboundRows.push({
        subscription_id: null,
        recipient_id: r.id,
        workspace_id: r.workspace_id,
        phone: m.from,
        direction: "in",
        kind: "resposta",
        status: "received",
        delivery_status: "received",
        triggered_by: "webhook_inbound",
        provider_message_id: inboundRows.length === 0 ? m.id : null,
        body: textSnippet,
      });
    }
    if (!inboundRows.length) {
      inboundRows.push({
        subscription_id: null,
        recipient_id: null,
        workspace_id: null,
        phone: m.from,
        direction: "in",
        kind: "resposta",
        status: "received",
        delivery_status: "received",
        triggered_by: "webhook_inbound",
        provider_message_id: m.id,
        body: textSnippet,
      });
    }

    const { error: logError } = await db.from("whatsapp_messages").insert(inboundRows);
    // id repetido: o Meta reenviou o mesmo evento, já tratado
    if (logError?.code === "23505") continue;

    // 1. Confirmação de código de 6 dígitos para destinatários pendentes
    if (pendingRecips.length) {
      const code = parseSixDigitCode(m.text);
      if (code) {
        const activated = await verifyRecipientCodeFromWebhook(db, m.from, code);
        if (activated.length) continue;
      }
    }

    if (!subIds.length && !recipRows.length) continue;

    // 2. Comandos PARAR / VOLTAR (atuam em subscriptions E recipients do mesmo número)
    const cmd = parseReplyCommand(m.text);
    const now = new Date().toISOString();
    if (cmd === "stop") {
      if (subIds.length) {
        await db.from("whatsapp_subscriptions").update({ opted_out_at: now }).in("id", subIds);
        for (const s of subRows) {
          await recordRecipientEvent(db, {
            workspaceId: s.workspace_id,
            subscriptionId: s.id,
            eventType: "opt_out",
            source: "webhook",
            phone: m.from,
            details: { command: "PARAR" },
          });
        }
      }
      if (recipRows.length) {
        const activeIds = recipRows.filter((r) => r.status === "active").map((r) => r.id);
        const pendingIds = recipRows.filter((r) => r.status === "pending").map((r) => r.id);
        if (activeIds.length) {
          await db.from("whatsapp_recipients").update({ opted_out_at: now, opt_out_reason: "PARAR" }).in("id", activeIds);
        }
        if (pendingIds.length) {
          await db.from("whatsapp_recipients").update({ status: "declined", opted_out_at: now, opt_out_reason: "PARAR" }).in("id", pendingIds);
        }
        for (const r of recipRows) {
          await recordRecipientEvent(db, {
            workspaceId: r.workspace_id,
            recipientId: r.id,
            eventType: "opt_out",
            source: "webhook",
            phone: m.from,
            details: { command: "PARAR", previous_status: r.status, project_id: r.project_id },
          });
        }
      }

      const replyRes = await sendText(m.from, STOP_REPLY);
      if (subIds.length) {
        await recordOut(db, subIds[0], "texto", replyRes, null, {
          workspaceId: subRows[0].workspace_id,
          phone: m.from,
          triggeredBy: "webhook_inbound",
        });
      } else if (recipRows.length) {
        await recordRecipientMessage(db, {
          workspaceId: recipRows[0].workspace_id,
          recipientId: recipRows[0].id,
          phone: m.from,
          direction: "out",
          kind: "texto",
          result: replyRes,
          triggeredBy: "webhook_inbound",
        });
      }
    } else if (cmd === "resume") {
      if (subIds.length) {
        await db.from("whatsapp_subscriptions").update({ opted_out_at: null, opted_in_at: now, opt_in_source: "whatsapp" }).in("id", subIds);
        for (const s of subRows) {
          await recordRecipientEvent(db, {
            workspaceId: s.workspace_id,
            subscriptionId: s.id,
            eventType: "resumed",
            source: "webhook",
            phone: m.from,
            details: { command: "VOLTAR" },
          });
        }
      }
      // Cadastros criados enquanto o telefone estava com PARAR ficaram bloqueados
      // (declined, sem verificação). VOLTAR ativa esses cadastros se o telefone já
      // tinha confirmado antes na mesma organização (consentimento por organização).
      // Sem confirmação anterior na organização, continuam bloqueados.
      const verifiedWorkspaces = new Set(verifiedRecips.map((r) => r.workspace_id));
      const blockedUnverified = recipRows.filter(
        (r) => r.verified_at === null && r.opted_out_at !== null && verifiedWorkspaces.has(r.workspace_id),
      );
      if (blockedUnverified.length) {
        await db
          .from("whatsapp_recipients")
          .update({ status: "active", verified_at: now, opted_in_at: now, opt_in_source: "whatsapp", opted_out_at: null, opt_out_reason: null })
          .in("id", blockedUnverified.map((r) => r.id));
        for (const r of blockedUnverified) {
          await recordRecipientEvent(db, {
            workspaceId: r.workspace_id,
            recipientId: r.id,
            eventType: "resumed",
            source: "webhook",
            phone: m.from,
            details: { command: "VOLTAR", previous_status: r.status, next_status: "active", project_id: r.project_id, reused_from_recipient_id: verifiedRecips.find((v) => v.workspace_id === r.workspace_id)?.id ?? null },
          });
        }
      }

      const resumableIds = verifiedRecips.map((r) => r.id);
      if (resumableIds.length) {
        await db
          .from("whatsapp_recipients")
          .update({ status: "active", opted_out_at: null, opt_out_reason: null, opted_in_at: now, opt_in_source: "whatsapp" })
          .in("id", resumableIds);
        for (const r of verifiedRecips) {
          await recordRecipientEvent(db, {
            workspaceId: r.workspace_id,
            recipientId: r.id,
            eventType: "resumed",
            source: "webhook",
            phone: m.from,
            details: { command: "VOLTAR", project_id: r.project_id },
          });
        }
      }
      if (subIds.length || resumableIds.length || blockedUnverified.length) {
        const replyRes = await sendText(m.from, RESUME_REPLY);
        if (subIds.length) {
          await recordOut(db, subIds[0], "texto", replyRes, null, {
            workspaceId: subRows[0].workspace_id,
            phone: m.from,
            triggeredBy: "webhook_inbound",
          });
        } else if (verifiedRecips.length || blockedUnverified.length) {
          const anchor = verifiedRecips[0] ?? blockedUnverified[0];
          await recordRecipientMessage(db, {
            workspaceId: anchor.workspace_id,
            recipientId: anchor.id,
            phone: m.from,
            direction: "out",
            kind: "texto",
            result: replyRes,
            triggeredBy: "webhook_inbound",
          });
        }
      }
    }
  }
  return Response.json({ ok: true }, { headers: NO_STORE });
}
