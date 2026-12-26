"use client";

import { Check, Copy, KeyRound, Plus, ShieldAlert, Trash2 } from "lucide-react";
import { useState, useTransition } from "react";
import { btn } from "@/components/ui/styles";
import { useToast } from "@/components/ui/Toast";
import { createMcpToken, revokeMcpToken, type McpTokenDTO } from "@/server/mcp/actions";

const MCP_ENDPOINT = "https://vyzualize.com.br/api/mcp";

export function McpSettingsPanel({ initialTokens }: { initialTokens: McpTokenDTO[] }) {
  const toast = useToast();
  const [tokens, setTokens] = useState<McpTokenDTO[]>(initialTokens);
  const [name, setName] = useState("");
  const [createdToken, setCreatedToken] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const copy = async (text: string, key: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      toast.show("Copiado para a área de transferência.");
      setTimeout(() => setCopiedKey((prev) => (prev === key ? null : prev)), 2000);
    } catch {
      toast.show("Não foi possível copiar automaticamente.");
    }
  };

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    startTransition(async () => {
      const res = await createMcpToken({ name });
      if (!res.ok) {
        toast.show(res.error);
        return;
      }
      setTokens((prev) => [res.token, ...prev]);
      setCreatedToken(res.rawToken);
      setName("");
      toast.show("Token MCP criado! Salve-o agora — ele não será exibido novamente.");
    });
  };

  const handleRevoke = (id: string) => {
    startTransition(async () => {
      const res = await revokeMcpToken(id);
      if (!res.ok) {
        toast.show(res.error);
        return;
      }
      setTokens((prev) => prev.map((t) => (t.id === id ? { ...t, revokedAt: new Date().toISOString() } : t)));
      toast.show("Token MCP revogado.");
    });
  };

  return (
    <div className="space-y-4">
      <section className="rounded-card border border-line bg-card p-5 space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-[16px] font-semibold text-fg">Servidor MCP (Claude / ChatGPT)</h2>
            <p className="mt-1 text-[13.5px] text-fg-2">
              Conecte o Vyzualize diretamente ao Claude, ChatGPT ou qualquer cliente compatível com Model Context Protocol (Streamable HTTP) em modo somente leitura.
            </p>
          </div>
          <span className="inline-flex items-center gap-1.5 rounded-chip bg-accent-soft px-2.5 py-1 text-[11.5px] font-semibold text-accent">
            <KeyRound size={13} aria-hidden /> Somente leitura
          </span>
        </div>

        <div className="rounded-control border border-line bg-surface p-3">
          <p className="text-[11.5px] font-medium text-fg-2">Endpoint MCP (Streamable HTTP)</p>
          <div className="mt-1.5 flex items-center gap-2">
            <code className="min-w-0 flex-1 truncate rounded bg-field px-2.5 py-1.5 text-[12.5px] text-fg">{MCP_ENDPOINT}</code>
            <button type="button" onClick={() => copy(MCP_ENDPOINT, "endpoint")} className={btn.small}>
              {copiedKey === "endpoint" ? <Check size={14} aria-hidden /> : <Copy size={14} aria-hidden />}
              {copiedKey === "endpoint" ? "Copiado" : "Copiar URL"}
            </button>
          </div>
          <p className="mt-2 text-[12px] text-fg-2">
            Ferramentas disponíveis: <code className="text-fg">list_dashboards</code>, <code className="text-fg">get_dashboard_kpis</code>, <code className="text-fg">list_creatives</code> e <code className="text-fg">list_alerts</code>.
          </p>
        </div>

        <form onSubmit={handleCreate} className="flex flex-col gap-2 sm:flex-row">
          <input
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Nome do token (ex.: Claude Desktop do Gustavo)"
            maxLength={80}
            className="h-9 flex-1 rounded-control border border-line bg-field px-3 text-[13.5px] text-fg outline-none focus:border-accent"
          />
          <button type="submit" disabled={pending || !name.trim()} className={`${btn.primary} h-9 shrink-0`}>
            <Plus size={14} aria-hidden /> Gerar novo token
          </button>
        </form>

        {createdToken && (
          <div className="rounded-control border border-amber-500/40 bg-amber-500/10 p-3.5 space-y-2">
            <div className="flex items-center gap-2 text-[13px] font-semibold text-amber-700 dark:text-amber-300">
              <ShieldAlert size={15} aria-hidden /> Copie este token agora — por segurança ele só aparece uma única vez
            </div>
            <div className="flex items-center gap-2">
              <code className="min-w-0 flex-1 overflow-x-auto rounded bg-card px-2.5 py-1.5 text-[12.5px] text-fg">{createdToken}</code>
              <button type="button" onClick={() => copy(createdToken, "token")} className={btn.small}>
                {copiedKey === "token" ? <Check size={14} aria-hidden /> : <Copy size={14} aria-hidden />}
                {copiedKey === "token" ? "Copiado" : "Copiar token"}
              </button>
            </div>
          </div>
        )}
      </section>

      <section className="rounded-card border border-line bg-card p-5 space-y-3">
        <h3 className="text-[14.5px] font-semibold text-fg">Tokens deste workspace</h3>
        {tokens.length === 0 ? (
          <p className="text-[13px] text-fg-2">Nenhum token MCP criado ainda.</p>
        ) : (
          <ul className="divide-y divide-line">
            {tokens.map((t) => (
              <li key={t.id} className="flex flex-wrap items-center justify-between gap-3 py-2.5 text-[13px]">
                <div className="min-w-0">
                  <p className="font-medium text-fg">
                    {t.name}{" "}
                    {t.revokedAt ? (
                      <span className="ml-1.5 rounded-chip bg-error-soft px-2 py-0.5 text-[11px] font-semibold text-error-fg">Revogado</span>
                    ) : (
                      <span className="ml-1.5 rounded-chip bg-emerald-500/15 px-2 py-0.5 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">Ativo</span>
                    )}
                  </p>
                  <p className="mt-0.5 text-[12px] text-fg-2">
                    Prefixo: <code>{t.tokenPrefix}…</code> · Criado em {new Date(t.createdAt).toLocaleDateString("pt-BR")}
                    {t.lastUsedAt ? ` · Último uso: ${new Date(t.lastUsedAt).toLocaleDateString("pt-BR")}` : " · Nunca usado"}
                  </p>
                </div>
                {!t.revokedAt && (
                  <button
                    type="button"
                    disabled={pending}
                    onClick={() => handleRevoke(t.id)}
                    className={`${btn.small} text-error-fg hover:border-error`}
                  >
                    <Trash2 size={13} aria-hidden /> Revogar
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>
      {toast.node}
    </div>
  );
}
