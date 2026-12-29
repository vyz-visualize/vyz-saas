"use client";

// Seção de destinatários do WhatsApp (clientes e equipe):
// mostra uso vs limite do plano, lista de destinatários com status/escopo/blocos,
// formulário de cadastro/edição (com suporte a pré-seleção via ?projectId ou ?dashboardId)
// e visualizador de logs detalhados (mensagens + linha do tempo de eventos).

import {
  CheckCircle2,
  Clock,
  Edit3,
  ExternalLink,
  History,
  Lock,
  Pause,
  Play,
  Plus,
  RefreshCw,
  Send,
  Trash2,
  Users,
  X,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { Checkbox } from "@/components/ui/controls";
import { Badge, TextField } from "@/components/ui/kit";
import { btn } from "@/components/ui/styles";
import { formatPhone } from "@/features/checkout/phone";
import type { WhatsappPageData } from "@/server/whatsapp/queries";
import type { RecipientView } from "@/server/whatsapp/recipients";
import {
  DEFAULT_WHATSAPP_BLOCKS,
  WHATSAPP_BLOCKS,
  WHATSAPP_SCOPES,
  type WhatsappBlock,
  type WhatsappRecipientKind,
  type WhatsappScope,
} from "./recipient-reports";
import { REPORT_KINDS, type ReportKind } from "./templates";

const STATUS_BADGE: Record<string, { label: string; tone: "ok" | "warn" | "error" | "neutral" }> = {
  active: { label: "Ativo", tone: "ok" },
  pending: { label: "Aguardando confirmação", tone: "warn" },
  declined: { label: "Cancelado (PARAR)", tone: "error" },
  expired: { label: "Convite expirado", tone: "neutral" },
};

const DELIVERY_LABEL: Record<string, string> = {
  queued: "na fila",
  sent: "enviada",
  delivered: "entregue",
  read: "lida",
  failed: "falhou",
  simulated: "simulado",
  simulado: "simulado",
  received: "recebida",
};

const EVENT_LABEL: Record<string, string> = {
  created: "Destinatário cadastrado",
  updated: "Preferências atualizadas",
  deleted: "Destinatário removido",
  code_sent: "Código de verificação enviado",
  code_failed: "Falha ao enviar código",
  verified: "Número verificado",
  opt_in: "Consentimento confirmado",
  opt_out: "Respondeu PARAR (descadastrado)",
  resumed: "Respondeu VOLTAR (reativado)",
  paused: "Envios pausados",
  unpaused: "Envios retomados",
  expired: "Convite expirado após 48h",
  report_sent: "Relatório enviado",
  report_failed: "Falha ao enviar relatório",
  report_skipped: "Envio pulado (sem dados)",
  portal_link_created: "Link do Portal criado",
  portal_link_revoked: "Link do Portal revogado",
  limit_blocked: "Bloqueado pelo limite do plano",
  delivery_updated: "Status de entrega atualizado",
};

const KIND_LABEL: Record<string, string> = {
  codigo: "Código",
  convite: "Convite",
  "boas-vindas": "Boas-vindas",
  diario: "Resumo diário",
  semanal: "Resumo semanal",
  alertas: "Alerta",
  teste: "Teste",
  texto: "Resposta da VYZ",
  resposta: "Resposta do destinatário",
};

type RecipientLogsResponse = {
  recipient: RecipientView;
  messages: {
    id: string;
    direction: string;
    kind: string;
    template: string | null;
    status: string;
    deliveryStatus: string | null;
    body: string | null;
    error: string | null;
    errorCode: string | null;
    scope: string | null;
    blocks: string[];
    triggeredBy: string | null;
    deliveredAt: string | null;
    readAt: string | null;
    failedAt: string | null;
    createdAt: string;
  }[];
  events: {
    id: string;
    eventType: string;
    source: string;
    actorId: string | null;
    details: Record<string, unknown>;
    createdAt: string;
  }[];
};

type Props = {
  workspaceId: string;
  timeZone: string;
  data: WhatsappPageData;
  notify: (msg: string) => void;
  initialProjectId?: string | null;
  initialDashboardId?: string | null;
};

type FormState = {
  editingId: string | null;
  kind: WhatsappRecipientKind;
  name: string;
  phone: string;
  notes: string;
  scope: WhatsappScope;
  projectIds: string[];
  dashboardIds: string[];
  reports: ReportKind[];
  blocks: WhatsappBlock[];
  portalDashboardId: string;
  consentDeclared: boolean;
};

function buildInitialForm(
  data: WhatsappPageData,
  initialProjectId?: string | null,
  initialDashboardId?: string | null,
): FormState {
  const validDash = initialDashboardId && data.dashboards.some((d) => d.id === initialDashboardId) ? initialDashboardId : null;
  const validProj = initialProjectId && data.projects.some((p) => p.id === initialProjectId) ? initialProjectId : null;
  const scope: WhatsappScope = validDash ? "dashboards" : data.projects.length ? "projects" : "organization";
  const projectIds = validProj ? [validProj] : !validDash && data.projects.length === 1 ? [data.projects[0].id] : [];
  const dashboardIds = validDash ? [validDash] : [];

  return {
    editingId: null,
    kind: "client",
    name: "",
    phone: "",
    notes: "",
    scope,
    projectIds,
    dashboardIds,
    reports: data.allowedReports.length ? [...data.allowedReports] : ["boas-vindas", "semanal"],
    blocks: [...DEFAULT_WHATSAPP_BLOCKS],
    portalDashboardId: validDash ?? "",
    consentDeclared: false,
  };
}

export function RecipientsSection({ workspaceId, timeZone, data, notify, initialProjectId, initialDashboardId }: Props) {
  const router = useRouter();
  const [recipients, setRecipients] = useState<RecipientView[]>(data.recipients);
  const [limit, setLimit] = useState(data.limit);
  const hasPrefill = Boolean(
    (initialProjectId && data.projects.some((p) => p.id === initialProjectId)) ||
      (initialDashboardId && data.dashboards.some((d) => d.id === initialDashboardId)),
  );
  const [formOpen, setFormOpen] = useState(hasPrefill && data.canManageRecipients);
  const [form, setForm] = useState<FormState>(() => buildInitialForm(data, initialProjectId, initialDashboardId));
  const [busyId, setBusyId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [confirmingId, setConfirmingId] = useState<string | null>(null);
  const [confirmCode, setConfirmCode] = useState("");

  const [logsOpenId, setLogsOpenId] = useState<string | null>(null);
  const [logsData, setLogsData] = useState<RecipientLogsResponse | null>(null);
  const [logsLoading, setLogsLoading] = useState(false);

  const allowedSet = useMemo(() => new Set(data.allowedReports), [data.allowedReports]);
  const projectMap = useMemo(() => new Map(data.projects.map((p) => [p.id, p.name])), [data.projects]);
  const dashboardMap = useMemo(() => new Map(data.dashboards.map((d) => [d.id, d])), [data.dashboards]);
  const fmt = useMemo(() => new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short", timeZone }), [timeZone]);

  const baseUrl = "/api/v1/workspaces/" + workspaceId + "/whatsapp/recipients";

  async function reloadList() {
    const res = await fetch(baseUrl, { cache: "no-store" });
    if (!res.ok) return;
    const json = (await res.json()) as { recipients: RecipientView[]; limit: WhatsappPageData["limit"] };
    setRecipients(json.recipients);
    setLimit(json.limit);
    router.refresh();
  }

  function openNewForm() {
    setError(null);
    setForm(buildInitialForm(data, initialProjectId, initialDashboardId));
    setFormOpen(true);
  }

  function openEditForm(r: RecipientView) {
    setError(null);
    setForm({
      editingId: r.id,
      kind: r.kind,
      name: r.name,
      phone: formatPhone(r.phone),
      notes: r.notes ?? "",
      scope: r.scope,
      projectIds: [...r.projectIds],
      dashboardIds: [...r.dashboardIds],
      reports: [...r.reports],
      blocks: [...r.blocks],
      portalDashboardId: r.portalDashboardId ?? "",
      consentDeclared: true,
    });
    setFormOpen(true);
  }

  const eligiblePortalDashboards = useMemo(() => {
    if (form.scope === "projects") {
      if (!form.projectIds.length) return [];
      const set = new Set(form.projectIds);
      return data.dashboards.filter((d) => d.projectId && set.has(d.projectId));
    }
    if (form.scope === "dashboards") {
      const set = new Set(form.dashboardIds);
      return data.dashboards.filter((d) => set.has(d.id));
    }
    return data.dashboards;
  }, [data.dashboards, form.scope, form.projectIds, form.dashboardIds]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSaving(true);
    try {
      const payload = {
        kind: form.kind,
        name: form.name.trim(),
        phone: form.phone,
        notes: form.notes.trim() || null,
        scope: form.scope,
        projectIds: form.scope === "projects" ? form.projectIds : [],
        dashboardIds: form.scope === "dashboards" ? form.dashboardIds : [],
        reports: form.reports,
        blocks: form.blocks,
        portalDashboardId: form.blocks.includes("portal") ? form.portalDashboardId || null : null,
        ...(form.editingId ? {} : { consentDeclared: form.consentDeclared }),
      };

      const targetUrl = form.editingId ? baseUrl + "/" + form.editingId : baseUrl;
      const res = await fetch(targetUrl, {
        method: form.editingId ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = (await res.json().catch(() => ({}))) as {
        error?: { message?: string };
        simulated?: boolean;
        created?: number;
        codeSent?: boolean;
        recipients?: RecipientView[];
      };
      if (!res.ok) {
        setError(json.error?.message ?? "Não foi possível salvar o destinatário.");
        return;
      }

      setFormOpen(false);
      await reloadList();
      if (form.editingId) {
        notify("Destinatário atualizado.");
      } else {
        const created = json.created ?? 1;
        const rows = json.recipients ?? [];
        const prefix =
          created > 1
            ? created + " cadastros criados (um por espaço)."
            : "Destinatário cadastrado!";
        if (rows.length && rows.every((x) => x.optedOutAt)) {
          notify(prefix + " O número respondeu PARAR antes; ele só volta a receber quando responder VOLTAR no WhatsApp.");
        } else if (rows.length && rows.every((x) => x.status === "active")) {
          notify(prefix + " O número já tinha confirmado nesta organização, então não foi preciso enviar novo código.");
        } else {
          notify(
            json.simulated
              ? prefix + " Código simulado no log do servidor."
              : prefix + " Código de confirmação enviado no WhatsApp.",
          );
        }
      }
    } finally {
      setSaving(false);
    }
  }

  async function handleResendCode(r: RecipientView) {
    setBusyId(r.id);
    setError(null);
    try {
      const res = await fetch(baseUrl + "/" + r.id + "/code", { method: "POST" });
      const json = (await res.json().catch(() => ({}))) as { error?: { message?: string }; simulated?: boolean };
      if (!res.ok) return setError(json.error?.message ?? "Falha ao reenviar código.");
      await reloadList();
      notify(json.simulated ? "Código simulado reenviado." : "Novo código enviado no WhatsApp do destinatário.");
    } finally {
      setBusyId(null);
    }
  }

  async function handleConfirmCode(r: RecipientView) {
    setBusyId(r.id);
    setError(null);
    try {
      const res = await fetch(baseUrl + "/" + r.id + "/confirm", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code: confirmCode }),
      });
      const json = (await res.json().catch(() => ({}))) as { error?: { message?: string } };
      if (!res.ok) return setError(json.error?.message ?? "Código inválido.");
      setConfirmingId(null);
      setConfirmCode("");
      await reloadList();
      notify(r.name + " confirmado e ativo!");
    } finally {
      setBusyId(null);
    }
  }

  async function handleSendTest(r: RecipientView) {
    setBusyId(r.id);
    setError(null);
    try {
      const res = await fetch(baseUrl + "/" + r.id + "/test", { method: "POST" });
      const json = (await res.json().catch(() => ({}))) as { error?: { message?: string }; status?: string };
      if (!res.ok) return setError(json.error?.message ?? "Falha ao enviar teste.");
      await reloadList();
      notify(
        json.status === "simulado"
          ? "Teste simulado registrado nos logs."
          : json.status === "sem dados"
            ? "Ainda não há dados sincronizados nesse escopo."
            : "Relatório de teste enviado para " + r.name + ".",
      );
    } finally {
      setBusyId(null);
    }
  }

  async function handleTogglePause(r: RecipientView) {
    setBusyId(r.id);
    setError(null);
    try {
      const res = await fetch(baseUrl + "/" + r.id, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ paused: !r.paused }),
      });
      const json = (await res.json().catch(() => ({}))) as { error?: { message?: string } };
      if (!res.ok) return setError(json.error?.message ?? "Falha ao alterar pausa.");
      await reloadList();
      notify(r.paused ? "Envios retomados para " + r.name + "." : "Envios pausados para " + r.name + ".");
    } finally {
      setBusyId(null);
    }
  }

  async function handleDelete(r: RecipientView) {
    if (!window.confirm("Remover " + r.name + " (" + formatPhone(r.phone) + ") dos relatórios por WhatsApp?")) return;
    setBusyId(r.id);
    setError(null);
    try {
      const res = await fetch(baseUrl + "/" + r.id, { method: "DELETE" });
      const json = (await res.json().catch(() => ({}))) as { error?: { message?: string } };
      if (!res.ok) return setError(json.error?.message ?? "Falha ao remover destinatário.");
      if (logsOpenId === r.id) {
        setLogsOpenId(null);
        setLogsData(null);
      }
      await reloadList();
      notify(r.name + " removido.");
    } finally {
      setBusyId(null);
    }
  }

  async function handleOpenLogs(r: RecipientView) {
    setLogsOpenId(r.id);
    setLogsLoading(true);
    setLogsData(null);
    try {
      const res = await fetch(baseUrl + "/" + r.id + "/logs", { cache: "no-store" });
      if (!res.ok) return;
      setLogsData((await res.json()) as RecipientLogsResponse);
    } finally {
      setLogsLoading(false);
    }
  }

  function spaceName(r: RecipientView): string | null {
    const pid = r.projectId ?? r.projectIds[0] ?? null;
    return pid ? (projectMap.get(pid) ?? null) : null;
  }

  function describeScope(r: RecipientView): string {
    if (r.scope === "organization") return "Organização inteira";
    if (r.scope === "projects") {
      const name = spaceName(r);
      return name ? "Relatório do espaço " + name : "Espaço selecionado";
    }
    const names = r.dashboardIds.map((id) => dashboardMap.get(id)?.name).filter(Boolean);
    const space = spaceName(r);
    const dash = names.length ? "Dashboard: " + names.join(", ") : "Dashboard selecionado";
    return space ? dash + " · espaço " + space : dash;
  }

  // Agrupa por telefone para deixar claro quando o mesmo número tem um cadastro em cada espaço.
  const phoneGroups = useMemo(() => {
    const groups = new Map<string, RecipientView[]>();
    for (const r of recipients) groups.set(r.phone, [...(groups.get(r.phone) ?? []), r]);
    return [...groups.entries()].map(([phone, items]) => ({ phone, items }));
  }, [recipients]);

  const selectedSpaceCount =
    form.scope === "projects"
      ? form.projectIds.length
      : form.scope === "dashboards"
        ? new Set(form.dashboardIds.map((id) => dashboardMap.get(id)?.projectId ?? "sem-espaco")).size
        : 1;

  if (!data.canManageRecipients) {
    return (
      <section className="rounded-card border border-line bg-card p-5 sm:p-6" aria-labelledby="h-wa-destinatarios">
        <div className="flex items-start gap-3">
          <Users size={18} aria-hidden className="mt-0.5 shrink-0 text-fg-2" />
          <div>
            <h2 id="h-wa-destinatarios" className="text-[16.5px] font-semibold tracking-[-0.015em]">
              Destinatários (clientes e equipe)
            </h2>
            <p className="mt-1 text-[13.5px] text-fg-2">
              Apenas membros e administradores da organização podem cadastrar números de clientes e equipe. Como visualizador, você gerencia apenas o seu próprio número acima.
            </p>
          </div>
        </div>
      </section>
    );
  }

  return (
    <section className="rounded-card border border-line bg-card p-5 sm:p-6 space-y-5" aria-labelledby="h-wa-destinatarios">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h2 id="h-wa-destinatarios" className="text-[16.5px] font-semibold tracking-[-0.015em]">
              Destinatários (clientes e equipe)
            </h2>
            <Badge tone={limit.mode === "account" && limit.used >= limit.max ? "warn" : "neutral"}>{limit.summary}</Badge>
          </div>
          <p className="mt-1 text-[13.5px] leading-relaxed text-fg-2">
            Cadastre o WhatsApp dos seus clientes ou equipe, escolha o espaço ou dashboard isolado e personalize os blocos do relatório. Cada cadastro vale para um espaço: o mesmo número pode ter um cadastro em cada espaço e recebe uma mensagem separada de cada um. O destinatário só começa a receber depois de confirmar o código de 6 dígitos (ou responder no próprio WhatsApp).
          </p>
        </div>
        {!formOpen && (
          <button type="button" className={btn.small + " shrink-0 max-sm:h-11 max-sm:w-full"} onClick={openNewForm}>
            <Plus size={15} aria-hidden /> Novo destinatário
          </button>
        )}
      </div>

      {error && (
        <p role="alert" className="rounded-control bg-error-soft px-3.5 py-2.5 text-[13px] text-error-fg">
          {error}
        </p>
      )}

      {formOpen && (
        <form onSubmit={handleSubmit} className="space-y-5 rounded-[calc(var(--r-card)-4px)] border border-accent/40 bg-surface-2/30 p-4 sm:p-5">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-[15px] font-semibold">{form.editingId ? "Editar destinatário" : "Novo destinatário"}</h3>
            <button type="button" className={btn.quiet} onClick={() => setFormOpen(false)}>
              <X size={15} aria-hidden /> Fechar
            </button>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <TextField
              label="Nome do cliente ou pessoa"
              value={form.name}
              onChange={(v) => setForm((f) => ({ ...f, name: v }))}
              placeholder="Ex.: Mariana (Clínica Vida)"
            />
            <TextField
              label="WhatsApp com DDD"
              value={form.phone}
              onChange={(v) => setForm((f) => ({ ...f, phone: formatPhone(v) }))}
              inputMode="tel"
              placeholder="(71) 99999-9999"
            />
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <span className="block text-[13px] font-medium text-fg">Tipo</span>
              <div className="mt-1.5 flex gap-2">
                {([
                  { id: "client", label: "Cliente" },
                  { id: "member", label: "Equipe" },
                ] as const).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setForm((f) => ({ ...f, kind: opt.id }))}
                    className={
                      "rounded-control border px-3 py-1.5 text-[13px] font-medium transition-colors " +
                      (form.kind === opt.id ? "border-accent bg-accent-soft text-accent" : "border-line bg-card text-fg-2 hover:text-fg")
                    }
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>
            <TextField
              label="Observação interna (opcional)"
              value={form.notes}
              onChange={(v) => setForm((f) => ({ ...f, notes: v.slice(0, 200) }))}
              placeholder="Ex.: Sócia-diretora, prefere foco em CPL"
            />
          </div>

          <div className="space-y-2.5">
            <span className="block text-[13.5px] font-semibold">Escopo dos dados</span>
            <div className="grid gap-2 sm:grid-cols-3">
              {WHATSAPP_SCOPES.map((sc) => (
                <button
                  key={sc.id}
                  type="button"
                  onClick={() => setForm((f) => ({ ...f, scope: sc.id, portalDashboardId: "" }))}
                  className={
                    "rounded-control border p-3 text-left transition-colors " +
                    (form.scope === sc.id ? "border-accent bg-accent-soft/40" : "border-line bg-card hover:bg-surface-2/50")
                  }
                >
                  <span className="block text-[13.5px] font-semibold text-fg">{sc.label}</span>
                  <span className="mt-0.5 block text-[12px] leading-snug text-fg-2">{sc.hint}</span>
                </button>
              ))}
            </div>

            {form.scope === "projects" && (
              <div className="space-y-2 rounded-control border border-line bg-card p-3.5">
                <p className="text-[12.5px] font-medium text-fg-2">
                  Escolha os espaços/clientes. Se marcar mais de um, será criado um cadastro por espaço e o número recebe uma mensagem separada de cada espaço.
                </p>
                {data.projects.length ? (
                  <div className="grid gap-2 sm:grid-cols-2">
                    {data.projects.map((p) => {
                      const usage = limit.perSpace[p.id];
                      const checked = form.projectIds.includes(p.id);
                      return (
                        <Checkbox
                          key={p.id}
                          label={p.name}
                          hint={limit.mode === "per_space" ? (usage?.used ?? 0) + " de " + limit.limit + " usado neste espaço" : undefined}
                          checked={checked}
                          onChange={(on) =>
                            setForm((f) => ({
                              ...f,
                              projectIds: on ? [...f.projectIds, p.id] : f.projectIds.filter((id) => id !== p.id),
                            }))
                          }
                        />
                      );
                    })}
                  </div>
                ) : (
                  <p className="text-[13px] text-fg-2">Nenhum espaço encontrado. Use o escopo &ldquo;Organização inteira&rdquo;.</p>
                )}
              </div>
            )}

            {form.scope === "dashboards" && (
              <div className="space-y-2 rounded-control border border-line bg-card p-3.5">
                <p className="text-[12.5px] font-medium text-fg-2">
                  Escolha os dashboards incluídos no relatório. Dashboards de espaços diferentes geram um cadastro por espaço.
                </p>
                {data.dashboards.length ? (
                  <div className="grid gap-2 sm:grid-cols-2">
                    {data.dashboards.map((d) => {
                      const checked = form.dashboardIds.includes(d.id);
                      return (
                        <Checkbox
                          key={d.id}
                          label={d.name}
                          hint={d.projectId ? projectMap.get(d.projectId) : undefined}
                          checked={checked}
                          onChange={(on) =>
                            setForm((f) => ({
                              ...f,
                              dashboardIds: on ? [...f.dashboardIds, d.id] : f.dashboardIds.filter((id) => id !== d.id),
                            }))
                          }
                        />
                      );
                    })}
                  </div>
                ) : (
                  <p className="text-[13px] text-fg-2">Nenhum dashboard encontrado.</p>
                )}
              </div>
            )}
          </div>

          <div className="space-y-2">
            <span className="block text-[13.5px] font-semibold">Quando enviar</span>
            <div className="grid gap-2 sm:grid-cols-2">
              {REPORT_KINDS.map((k) => {
                const permitted = allowedSet.has(k.id);
                return (
                  <div
                    key={k.id}
                    className={"flex items-start justify-between gap-2 rounded-control border border-line bg-card px-3.5 py-2.5 " + (permitted ? "" : "opacity-75")}
                  >
                    <Checkbox
                      label={k.label}
                      hint={k.hint}
                      checked={permitted && form.reports.includes(k.id)}
                      disabled={!permitted}
                      onChange={(on) =>
                        setForm((f) => ({
                          ...f,
                          reports: on ? [...f.reports, k.id] : f.reports.filter((id) => id !== k.id),
                        }))
                      }
                    />
                    {!permitted && (
                      <Link
                        href="/painel/plano"
                        className="inline-flex shrink-0 items-center gap-1 rounded-full border border-line px-2 py-0.5 text-[11px] font-medium text-fg-2"
                      >
                        <Lock size={10} aria-hidden /> Avançado
                      </Link>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          <div className="space-y-2.5">
            <span className="block text-[13.5px] font-semibold">O que entra no relatório</span>
            <div className="grid gap-2 sm:grid-cols-2">
              {WHATSAPP_BLOCKS.map((b) => (
                <div key={b.id} className="rounded-control border border-line bg-card px-3.5 py-2.5">
                  <Checkbox
                    label={b.label}
                    hint={b.hint}
                    checked={form.blocks.includes(b.id)}
                    onChange={(on) =>
                      setForm((f) => ({
                        ...f,
                        blocks: on ? [...f.blocks, b.id] : f.blocks.filter((id) => id !== b.id),
                      }))
                    }
                  />
                </div>
              ))}
            </div>

            {form.blocks.includes("portal") && (
              <div className="rounded-control border border-line bg-card p-3.5">
                <label className="block text-[13px] font-medium text-fg" htmlFor="portal-dashboard-select">
                  Dashboard do Portal do Cliente
                </label>
                <p className="mt-0.5 text-[12px] text-fg-2">
                  Um link só de leitura dedicado será criado automaticamente para este destinatário.
                </p>
                <select
                  id="portal-dashboard-select"
                  value={form.portalDashboardId}
                  onChange={(e) => setForm((f) => ({ ...f, portalDashboardId: e.target.value }))}
                  className="mt-2 h-10 w-full rounded-control border border-line bg-bg px-3 text-[13.5px] text-fg outline-none focus:border-accent"
                >
                  <option value="">Selecione um dashboard…</option>
                  {eligiblePortalDashboards.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name}
                      {d.projectId && projectMap.get(d.projectId) ? " (" + projectMap.get(d.projectId) + ")" : ""}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          {!form.editingId && (
            <Checkbox
              label="Confirmo que este destinatário autorizou receber relatórios pelo WhatsApp (LGPD)."
              hint="Mesmo com a autorização, ele receberá um código de 6 dígitos e precisará confirmar respondendo o código no WhatsApp antes de receber qualquer relatório."
              checked={form.consentDeclared}
              onChange={(v) => setForm((f) => ({ ...f, consentDeclared: v }))}
            />
          )}

          <div className="flex flex-col gap-2 sm:flex-row">
            <button type="submit" className={btn.small + " max-sm:h-11"} disabled={saving}>
              {saving
                ? "Salvando…"
                : form.editingId
                  ? "Salvar alterações"
                  : selectedSpaceCount > 1
                    ? "Cadastrar em " + selectedSpaceCount + " espaços"
                    : "Cadastrar e enviar código"}
            </button>
            <button type="button" className={btn.quiet + " max-sm:h-11"} disabled={saving} onClick={() => setFormOpen(false)}>
              Cancelar
            </button>
          </div>
        </form>
      )}

      {recipients.length === 0 ? (
        <div className="rounded-[calc(var(--r-card)-4px)] border border-dashed border-line p-5 text-center">
          <p className="text-[14px] text-fg-2">Nenhum destinatário cadastrado ainda.</p>
          {!formOpen && (
            <button type="button" className={btn.subtle + " mt-3"} onClick={openNewForm}>
              <Plus size={14} aria-hidden /> Cadastrar primeiro cliente
            </button>
          )}
        </div>
      ) : (
        <div className="space-y-4">
          {phoneGroups.map((g) => (
            <div key={g.phone} className={g.items.length > 1 ? "space-y-2 rounded-[calc(var(--r-card)-2px)] border border-line/70 bg-surface-2/20 p-2.5" : ""}>
              {g.items.length > 1 && (
                <p className="px-1.5 pt-0.5 text-[12.5px] font-medium text-fg-2">
                  <span className="tnum">{formatPhone(g.phone)}</span> · {g.items.length} cadastros, um por espaço (recebe uma mensagem separada de cada espaço)
                </p>
              )}
        <ul className="space-y-3">
          {g.items.map((r) => {
            const st = r.optedOutAt
              ? STATUS_BADGE.declined
              : r.paused
                ? { label: "Pausado", tone: "neutral" as const }
                : STATUS_BADGE[r.status] ?? { label: r.status, tone: "neutral" as const };
            const isBusy = busyId === r.id;

            return (
              <li key={r.id} className="rounded-[calc(var(--r-card)-4px)] border border-line p-4 space-y-3">
                <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <strong className="text-[15px]">{r.name}</strong>
                      <span className="text-[13.5px] text-fg-2 tnum">{formatPhone(r.phone)}</span>
                      <Badge tone={st.tone}>{st.label}</Badge>
                      <Badge tone="neutral">{r.kind === "member" ? "Equipe" : "Cliente"}</Badge>
                      <Badge tone="ok">
                        {r.scope === "organization" ? "Organização inteira" : "Espaço: " + (spaceName(r) ?? "selecionado")}
                      </Badge>
                      {r.hasPortalLink && (
                        <Badge tone="neutral">
                          <ExternalLink size={11} aria-hidden className="mr-1 inline" />
                          Portal
                        </Badge>
                      )}
                    </div>
                    <p className="text-[13px] text-fg-2">{describeScope(r)}</p>
                    {r.notes && <p className="text-[12.5px] text-fg-2 italic">{r.notes}</p>}
                  </div>

                  <div className="flex flex-wrap gap-1.5">
                    {r.status === "pending" && (
                      <>
                        <button
                          type="button"
                          className={btn.subtle}
                          disabled={isBusy}
                          onClick={() => {
                            setConfirmingId(confirmingId === r.id ? null : r.id);
                            setConfirmCode("");
                          }}
                        >
                          <CheckCircle2 size={14} aria-hidden /> Confirmar código
                        </button>
                        <button type="button" className={btn.quiet} disabled={isBusy} onClick={() => handleResendCode(r)}>
                          <RefreshCw size={14} aria-hidden /> Reenviar
                        </button>
                      </>
                    )}
                    {(r.status === "expired" || r.status === "declined") && (
                      <button type="button" className={btn.subtle} disabled={isBusy} onClick={() => handleResendCode(r)}>
                        <RefreshCw size={14} aria-hidden /> Reenviar código
                      </button>
                    )}
                    {r.status === "active" && !r.optedOutAt && (
                      <>
                        <button type="button" className={btn.subtle} disabled={isBusy} onClick={() => handleSendTest(r)}>
                          <Send size={14} aria-hidden /> Testar
                        </button>
                        <button type="button" className={btn.quiet} disabled={isBusy} onClick={() => handleTogglePause(r)}>
                          {r.paused ? <Play size={14} aria-hidden /> : <Pause size={14} aria-hidden />}
                          {r.paused ? "Retomar" : "Pausar"}
                        </button>
                      </>
                    )}
                    <button type="button" className={btn.quiet} disabled={isBusy} onClick={() => openEditForm(r)}>
                      <Edit3 size={14} aria-hidden /> Editar
                    </button>
                    <button type="button" className={btn.quiet} disabled={isBusy} onClick={() => handleOpenLogs(r)}>
                      <History size={14} aria-hidden /> Logs
                    </button>
                    <button type="button" className={btn.quiet + " text-error-fg"} disabled={isBusy} onClick={() => handleDelete(r)}>
                      <Trash2 size={14} aria-hidden /> Remover
                    </button>
                  </div>
                </div>

                <div className="flex flex-wrap gap-x-4 gap-y-1 text-[12px] text-fg-2">
                  <span>
                    <strong>Relatórios:</strong> {r.reports.map((k) => KIND_LABEL[k] ?? k).join(", ") || "nenhum"}
                  </span>
                  <span>
                    <strong>Blocos:</strong> {r.blocks.join(", ")}
                  </span>
                  {r.lastSentAt && (
                    <span className="inline-flex items-center gap-1 tnum">
                      <Clock size={12} aria-hidden />
                      Último envio: {fmt.format(new Date(r.lastSentAt))} ({KIND_LABEL[r.lastSentKind ?? ""] ?? r.lastSentKind} ·{" "}
                      {DELIVERY_LABEL[r.lastSentStatus ?? ""] ?? r.lastSentStatus ?? "-"})
                    </span>
                  )}
                </div>

                {r.lastError && <p className="text-[12.5px] text-error-fg">Último erro: {r.lastError}</p>}

                {r.status === "pending" && r.inviteExpiresAt && (
                  <p className="text-[12px] text-fg-2">
                    Aguardando o destinatário responder o código de 6 dígitos no WhatsApp (expira em {fmt.format(new Date(r.inviteExpiresAt))}).
                  </p>
                )}

                {confirmingId === r.id && (
                  <form
                    className="flex flex-wrap items-end gap-2 rounded-control border border-line bg-surface-2/50 p-3"
                    onSubmit={(e) => {
                      e.preventDefault();
                      handleConfirmCode(r);
                    }}
                  >
                    <div className="w-44">
                      <TextField
                        label="Código de 6 dígitos"
                        value={confirmCode}
                        onChange={(v) => setConfirmCode(v.replace(/\D/g, "").slice(0, 6))}
                        inputMode="numeric"
                        placeholder="000000"
                      />
                    </div>
                    <button type="submit" className={btn.small} disabled={isBusy || confirmCode.length !== 6}>
                      Confirmar
                    </button>
                    <button type="button" className={btn.quiet} onClick={() => setConfirmingId(null)}>
                      Cancelar
                    </button>
                  </form>
                )}

                {logsOpenId === r.id && (
                  <div className="space-y-4 rounded-control border border-line bg-surface-2/40 p-4">
                    <div className="flex items-center justify-between gap-2">
                      <h4 className="text-[14px] font-semibold">Logs detalhados · {r.name}</h4>
                      <button
                        type="button"
                        className={btn.quiet}
                        onClick={() => {
                          setLogsOpenId(null);
                          setLogsData(null);
                        }}
                      >
                        <X size={14} aria-hidden /> Fechar
                      </button>
                    </div>

                    {logsLoading ? (
                      <p className="text-[13px] text-fg-2">Carregando histórico…</p>
                    ) : logsData ? (
                      <div className="grid gap-4 lg:grid-cols-2">
                        <div className="space-y-2">
                          <p className="text-[12.5px] font-semibold uppercase tracking-wide text-fg-2">
                            Mensagens ({logsData.messages.length})
                          </p>
                          {logsData.messages.length === 0 ? (
                            <p className="text-[13px] text-fg-2">Nenhuma mensagem registrada.</p>
                          ) : (
                            <ul className="max-h-72 space-y-2 overflow-y-auto pr-1">
                              {logsData.messages.map((m) => (
                                <li key={m.id} className="rounded-control border border-line bg-card p-3 text-[12.5px]">
                                  <div className="flex items-center justify-between gap-2">
                                    <strong>{KIND_LABEL[m.kind] ?? m.kind}</strong>
                                    <span className={"tnum " + (m.status === "failed" ? "text-error-fg" : "text-fg-2")}>
                                      {DELIVERY_LABEL[m.deliveryStatus ?? m.status] ?? m.status}
                                    </span>
                                  </div>
                                  {m.body && <p className="mt-1 line-clamp-3 whitespace-pre-line text-fg">{m.body}</p>}
                                  {m.error && (
                                    <p className="mt-1 text-error-fg">
                                      Erro{m.errorCode ? " (" + m.errorCode + ")" : ""}: {m.error}
                                    </p>
                                  )}
                                  <p className="mt-1 text-[11px] text-fg-2 tnum">
                                    {fmt.format(new Date(m.createdAt))}
                                    {m.deliveredAt ? " · entregue " + fmt.format(new Date(m.deliveredAt)) : ""}
                                    {m.readAt ? " · lida " + fmt.format(new Date(m.readAt)) : ""}
                                    {m.triggeredBy ? " · origem: " + m.triggeredBy : ""}
                                  </p>
                                </li>
                              ))}
                            </ul>
                          )}
                        </div>

                        <div className="space-y-2">
                          <p className="text-[12.5px] font-semibold uppercase tracking-wide text-fg-2">
                            Trilha de auditoria ({logsData.events.length})
                          </p>
                          {logsData.events.length === 0 ? (
                            <p className="text-[13px] text-fg-2">Nenhum evento registrado.</p>
                          ) : (
                            <ul className="max-h-72 space-y-2 overflow-y-auto pr-1">
                              {logsData.events.map((ev) => (
                                <li key={ev.id} className="rounded-control border border-line bg-card px-3 py-2 text-[12.5px]">
                                  <div className="flex items-center justify-between gap-2">
                                    <span className="font-medium text-fg">{EVENT_LABEL[ev.eventType] ?? ev.eventType}</span>
                                    <span className="text-[11px] text-fg-2">{ev.source}</span>
                                  </div>
                                  <p className="mt-0.5 text-[11px] text-fg-2 tnum">{fmt.format(new Date(ev.createdAt))}</p>
                                </li>
                              ))}
                            </ul>
                          )}
                        </div>
                      </div>
                    ) : (
                      <p className="text-[13px] text-error-fg">Não foi possível carregar os logs.</p>
                    )}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
