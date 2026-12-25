"use client";

// Modal didático em /painel/contas para gerar, copiar e revogar Links de Conexão para o Cliente.

import { Check, Copy, Link2, MessageCircle, ShieldCheck, Trash2 } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Modal } from "@/components/ui/kit";
import { btn } from "@/components/ui/styles";
import { btnSmallOutline } from "./ui";
import { PlatformIcon } from "@/components/brand/PlatformIcon";
import { inviteableProviders } from "./catalog";
import { buildClientInviteMessage } from "./client-invite";
import { PROVIDERS, type ProviderId } from "./providers";

type InviteSummary = {
  id: string;
  projectId: string;
  projectName: string;
  clientName: string;
  allowedProviders: ProviderId[];
  status: "active" | "expired" | "revoked";
  expiresAt: string;
  usedAt: string | null;
  createdAt: string;
};

type Props = {
  open: boolean;
  onClose: () => void;
  projects: readonly { id: string; name: string }[];
  loginReady: readonly ProviderId[];
  agencyName: string;
};

export function ClientInviteModal({ open, onClose, projects, loginReady, agencyName }: Props) {
  const options = useMemo(() => inviteableProviders(loginReady), [loginReady]);
  const [projectId, setProjectId] = useState(projects[0]?.id ?? "");
  const [clientName, setClientName] = useState(projects[0]?.name ?? "");
  const [selected, setSelected] = useState<ProviderId[]>(() =>
    options.filter((o) => o.id === "meta" || o.id === "google" || o.id === "ga4").map((o) => o.id),
  );
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [generated, setGenerated] = useState<{ url: string; clientName: string; providers: ProviderId[] } | null>(null);
  const [copied, setCopied] = useState<"link" | "msg" | null>(null);
  const [invites, setInvites] = useState<InviteSummary[]>([]);
  const [loadingList, setLoadingList] = useState(false);

  const loadInvites = useCallback(async () => {
    setLoadingList(true);
    try {
      const res = await fetch("/api/integrations/client-invites");
      if (res.ok) {
        const data = (await res.json()) as { invites?: InviteSummary[] };
        setInvites(data.invites ?? []);
      }
    } finally {
      setLoadingList(false);
    }
  }, []);

  useEffect(() => {
    if (!open) return;
    let alive = true;
    void fetch("/api/integrations/client-invites")
      .then((res) => (res.ok ? (res.json() as Promise<{ invites?: InviteSummary[] }>) : null))
      .then((data) => {
        if (alive && data) setInvites(data.invites ?? []);
      });
    return () => {
      alive = false;
    };
  }, [open]);

  function toggleProvider(id: ProviderId) {
    setSelected((prev) => (prev.includes(id) ? prev.filter((p) => p !== id) : [...prev, id]));
  }

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    if (!projectId) {
      setError("Crie ou selecione um cliente (workspace) primeiro.");
      return;
    }
    if (selected.length === 0) {
      setError("Marque pelo menos uma plataforma para o cliente conectar.");
      return;
    }
    setCreating(true);
    setError(null);
    try {
      const res = await fetch("/api/integrations/client-invites", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          projectId,
          clientName: clientName.trim() || projects.find((p) => p.id === projectId)?.name || "Cliente",
          allowedProviders: selected,
          ttlDays: 7,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as { url?: string; error?: string };
      if (!res.ok || !data.url) {
        setError(data.error || "Não foi possível gerar o link agora.");
      } else {
        setGenerated({ url: data.url, clientName: clientName.trim() || "Cliente", providers: [...selected] });
        void loadInvites();
      }
    } catch {
      setError("Erro de rede ao gerar o link.");
    } finally {
      setCreating(false);
    }
  }

  async function handleRevoke(id: string) {
    const res = await fetch(`/api/integrations/client-invites/${id}`, { method: "DELETE" });
    if (res.ok) {
      setInvites((list) => list.map((inv) => (inv.id === id ? { ...inv, status: "revoked" } : inv)));
    }
  }

  async function copyText(kind: "link" | "msg", text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(kind);
      window.setTimeout(() => setCopied(null), 2000);
    } catch {
      setError("Não foi possível copiar automaticamente. Selecione e copie o link manualmente.");
    }
  }

  return (
    <Modal open={open} onClose={onClose} title="Enviar link para o cliente conectar" wide>
      <div className="space-y-6">
        <div className="flex items-start gap-3 rounded-card bg-accent-soft/50 p-3.5 text-[13.5px]">
          <ShieldCheck size={18} className="mt-0.5 shrink-0 text-accent" aria-hidden />
          <p className="text-fg-2">
            O cliente abre o link com a <strong className="font-medium text-fg">marca da sua agência</strong>, conecta as próprias contas em modo somente leitura sem criar login no Vyzualize e as contas entram automaticamente vinculadas ao cliente certo.
          </p>
        </div>

        <form onSubmit={handleCreate} className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block space-y-1">
              <span className="text-[12.5px] font-medium text-fg">Cliente (workspace)</span>
              <select
                value={projectId}
                onChange={(e) => {
                  const nextId = e.target.value;
                  setProjectId(nextId);
                  const found = projects.find((x) => x.id === nextId);
                  if (found) setClientName(found.name);
                }}
                className="h-10 w-full rounded-control border border-line bg-field px-3 text-[13.5px] text-fg outline-none focus-visible:border-accent"
              >
                {projects.length === 0 ? (
                  <option value="">Nenhum cliente cadastrado</option>
                ) : (
                  projects.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))
                )}
              </select>
            </label>
            <label className="block space-y-1">
              <span className="text-[12.5px] font-medium text-fg">Nome exibido no convite</span>
              <input
                type="text"
                value={clientName}
                onChange={(e) => setClientName(e.target.value)}
                placeholder="Ex.: Loja da Ana"
                maxLength={140}
                className="h-10 w-full rounded-control border border-line bg-field px-3 text-[13.5px] text-fg outline-none focus-visible:border-accent"
              />
            </label>
          </div>

          <div className="space-y-2">
            <span className="block text-[12.5px] font-medium text-fg">Plataformas que o cliente vai conectar</span>
            <div className="grid gap-2 sm:grid-cols-2">
              {options.map((opt) => {
                const checked = selected.includes(opt.id);
                return (
                  <label
                    key={opt.id}
                    className={`flex cursor-pointer items-center gap-2.5 rounded-control border px-3 py-2 text-[13px] transition-colors ${
                      checked ? "border-accent bg-accent-soft/40" : "border-line bg-bg hover:border-accent/50"
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleProvider(opt.id)}
                      className="size-4 accent-[var(--accent)]"
                    />
                    <PlatformIcon id={opt.id} size={18} />
                    <span className="min-w-0 flex-1 truncate font-medium text-fg">{opt.name}</span>
                    <span className="text-[11px] text-fg-2">{opt.hasOAuth ? "OAuth" : "Token"}</span>
                  </label>
                );
              })}
            </div>
          </div>

          {error && (
            <p role="alert" className="rounded-control bg-error-soft px-3 py-2 text-[13px] text-error-fg">
              {error}
            </p>
          )}

          <button type="submit" disabled={creating || projects.length === 0} className={btn.small}>
            <Link2 size={15} aria-hidden />
            {creating ? "Gerando link…" : "Gerar link válido por 7 dias"}
          </button>
        </form>

        {generated && (
          <div className="space-y-3 rounded-card border border-accent/50 bg-accent-soft/30 p-4">
            <p className="text-[13.5px] font-semibold text-fg">Link pronto para enviar a {generated.clientName}</p>
            <input
              type="text"
              readOnly
              value={generated.url}
              onFocus={(e) => e.currentTarget.select()}
              className="h-9 w-full rounded-control border border-line bg-card px-3 text-[12.5px] text-fg"
            />
            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={() => void copyText("link", generated.url)} className={btn.small}>
                {copied === "link" ? <Check size={14} aria-hidden /> : <Copy size={14} aria-hidden />}
                {copied === "link" ? "Link copiado!" : "Copiar link"}
              </button>
              <button
                type="button"
                onClick={() =>
                  void copyText(
                    "msg",
                    buildClientInviteMessage({
                      clientName: generated.clientName,
                      agencyName,
                      url: generated.url,
                      providerNames: generated.providers.map((p) => PROVIDERS[p].name),
                    }),
                  )
                }
                className={btnSmallOutline}
              >
                {copied === "msg" ? <Check size={14} aria-hidden /> : <MessageCircle size={14} aria-hidden />}
                {copied === "msg" ? "Mensagem copiada!" : "Copiar mensagem p/ WhatsApp"}
              </button>
            </div>
          </div>
        )}

        <div className="space-y-2.5 border-t border-line pt-4">
          <p className="text-[13.5px] font-semibold text-fg">Links recentes</p>
          {loadingList && invites.length === 0 ? (
            <p className="text-[13px] text-fg-2">Carregando…</p>
          ) : invites.length === 0 ? (
            <p className="text-[13px] text-fg-2">Nenhum link gerado ainda.</p>
          ) : (
            <ul className="space-y-2">
              {invites.slice(0, 8).map((inv) => (
                <li
                  key={inv.id}
                  className="flex flex-col gap-2 rounded-control border border-line bg-bg p-3 text-[12.5px] sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="min-w-0">
                    <p className="font-medium text-fg">
                      {inv.clientName}{" "}
                      <span className="font-normal text-fg-2">
                        · {inv.allowedProviders.map((p) => PROVIDERS[p]?.name ?? p).join(", ")}
                      </span>
                    </p>
                    <p className="mt-0.5 text-fg-2">
                      {inv.status === "active"
                        ? `Ativo até ${new Date(inv.expiresAt).toLocaleDateString("pt-BR")}`
                        : inv.status === "revoked"
                          ? "Revogado"
                          : "Expirado"}
                      {inv.usedAt ? ` · Usado em ${new Date(inv.usedAt).toLocaleDateString("pt-BR")}` : ""}
                    </p>
                  </div>
                  {inv.status === "active" && (
                    <button
                      type="button"
                      onClick={() => void handleRevoke(inv.id)}
                      className="inline-flex h-8 shrink-0 items-center gap-1 rounded-control border border-line px-2.5 text-[12px] text-fg-2 hover:border-error-fg/40 hover:text-error-fg"
                    >
                      <Trash2 size={13} aria-hidden /> Revogar
                    </button>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </Modal>
  );
}
