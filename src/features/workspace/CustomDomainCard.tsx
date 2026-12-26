"use client";

import { CheckCircle2, Copy, Globe, RefreshCw, Trash2, AlertCircle } from "lucide-react";
import { useEffect, useState } from "react";
import { Badge, TextField } from "@/components/ui/kit";
import { btn } from "@/components/ui/styles";
import type { CustomDomainDTO, DnsInstructions } from "./custom-domain";

type ApiResponse = {
  ok: boolean;
  error?: string;
  verified?: boolean;
  cnameOk?: boolean;
  txtOk?: boolean;
  domain?: CustomDomainDTO | null;
  instructions?: DnsInstructions | null;
};

export function CustomDomainCard({
  canEdit,
  hasWhiteLabel,
  notify,
}: {
  canEdit: boolean;
  hasWhiteLabel: boolean;
  notify: (msg: string) => void;
}) {
  const [hostname, setHostname] = useState("");
  const [domain, setDomain] = useState<CustomDomainDTO | null>(null);
  const [instructions, setInstructions] = useState<DnsInstructions | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    fetch("/api/workspace/custom-domain")
      .then((r) => r.json() as Promise<ApiResponse>)
      .then((res) => {
        if (!active || !res.ok) return;
        setDomain(res.domain ?? null);
        setInstructions(res.instructions ?? null);
        if (res.domain?.hostname) setHostname(res.domain.hostname);
      })
      .catch(() => {})
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const copyText = (val: string, label: string) => {
    navigator.clipboard?.writeText(val).then(() => notify(`${label} copiado.`)).catch(() => {});
  };

  const handleSave = async () => {
    setError(null);
    setSaving(true);
    try {
      const res = await fetch("/api/workspace/custom-domain", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ hostname }),
      });
      const json = (await res.json()) as ApiResponse;
      if (!res.ok || !json.ok) {
        setError(json.error ?? "Não foi possível salvar o domínio.");
        return;
      }
      setDomain(json.domain ?? null);
      setInstructions(json.instructions ?? null);
      if (json.domain?.hostname) setHostname(json.domain.hostname);
      notify("Domínio salvo. Configure os registros DNS abaixo e clique em Verificar DNS.");
    } catch {
      setError("Não foi possível salvar o domínio.");
    } finally {
      setSaving(false);
    }
  };

  const handleVerify = async () => {
    setError(null);
    setVerifying(true);
    try {
      const res = await fetch("/api/workspace/custom-domain/verify", { method: "POST" });
      const json = (await res.json()) as ApiResponse;
      if (!res.ok || !json.ok) {
        setError(json.error ?? "Não foi possível verificar o DNS.");
        return;
      }
      setDomain(json.domain ?? null);
      setInstructions(json.instructions ?? null);
      if (json.verified) notify("Domínio verificado com sucesso! Links públicos já podem usar seu domínio.");
      else setError(json.domain?.lastError ?? "DNS ainda não propagado. Tente novamente em alguns minutos.");
    } catch {
      setError("Não foi possível verificar o DNS.");
    } finally {
      setVerifying(false);
    }
  };

  const handleRemove = async () => {
    setError(null);
    setSaving(true);
    try {
      const res = await fetch("/api/workspace/custom-domain", { method: "DELETE" });
      const json = (await res.json()) as ApiResponse;
      if (!res.ok || !json.ok) {
        setError(json.error ?? "Não foi possível remover o domínio.");
        return;
      }
      setDomain(null);
      setInstructions(null);
      setHostname("");
      notify("Domínio próprio removido.");
    } catch {
      setError("Não foi possível remover o domínio.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-4 rounded-card border border-line bg-card p-5">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex items-start gap-2.5">
          <span className="mt-0.5 inline-flex size-7 shrink-0 items-center justify-center rounded-full bg-accent-soft text-accent">
            <Globe size={15} aria-hidden />
          </span>
          <div>
            <h3 className="text-[15px] font-semibold text-fg">Domínio próprio para links compartilhados</h3>
            <p className="mt-0.5 text-[13px] text-fg-2">
              Sirva seus relatórios públicos em <code className="rounded bg-surface-2 px-1 py-0.5 text-[12px]">painel.suaagencia.com.br/r/...</code> em vez do domínio da Vyzualize.
            </p>
          </div>
        </div>
        {domain && (
          <Badge tone={domain.status === "verified" ? "ok" : domain.status === "failed" ? "warn" : "neutral"}>
            {domain.status === "verified" ? "Verificado" : domain.status === "failed" ? "Aguardando ajuste DNS" : "Aguardando DNS"}
          </Badge>
        )}
      </div>

      {!hasWhiteLabel ? (
        <p className="text-[13px] text-fg-2">Disponível nos planos pagos com White-Label ativo.</p>
      ) : loading ? (
        <p className="text-[13px] text-fg-2">Carregando configuração de domínio…</p>
      ) : (
        <>
          <div className="flex flex-col gap-2.5 sm:flex-row sm:items-end">
            <div className="min-w-0 flex-1">
              <TextField
                label="Subdomínio da agência"
                placeholder="painel.suaagencia.com.br"
                value={hostname}
                onChange={setHostname}
                disabled={!canEdit || saving}
              />
            </div>
            {canEdit && (
              <div className="flex gap-2">
                <button type="button" onClick={handleSave} disabled={saving || !hostname.trim()} className={btn.small}>
                  {saving ? "Salvando…" : domain ? "Atualizar domínio" : "Salvar domínio"}
                </button>
                {domain && (
                  <button type="button" onClick={handleRemove} disabled={saving} className={btn.quiet} title="Remover domínio">
                    <Trash2 size={14} aria-hidden />
                  </button>
                )}
              </div>
            )}
          </div>

          {domain && instructions && (
            <div className="space-y-3 rounded-control border border-line bg-surface-2/50 p-4">
              <p className="text-[13px] font-medium text-fg">Configure estes 2 registros no painel de DNS do seu domínio:</p>
              <div className="space-y-2 text-[12.5px]">
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-control border border-line bg-card px-3 py-2">
                  <div className="min-w-0 space-y-0.5">
                    <span className="font-semibold text-fg">1. CNAME</span>
                    <p className="truncate text-fg-2">
                      Nome: <code className="text-fg">{instructions.cname.host}</code> → Valor: <code className="text-fg">{instructions.cname.value}</code>
                    </p>
                  </div>
                  <button type="button" onClick={() => copyText(instructions.cname.value, "Valor CNAME")} className={btn.quiet}>
                    <Copy size={13} aria-hidden /> Copiar
                  </button>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-control border border-line bg-card px-3 py-2">
                  <div className="min-w-0 space-y-0.5">
                    <span className="font-semibold text-fg">2. TXT (verificação)</span>
                    <p className="truncate text-fg-2">
                      Nome: <code className="text-fg">{instructions.txt.host}</code> → Valor: <code className="text-fg">{instructions.txt.value}</code>
                    </p>
                  </div>
                  <button type="button" onClick={() => copyText(instructions.txt.value, "Valor TXT")} className={btn.quiet}>
                    <Copy size={13} aria-hidden /> Copiar
                  </button>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                {domain.status === "verified" ? (
                  <p className="inline-flex items-center gap-1.5 text-[12.5px] font-medium text-accent">
                    <CheckCircle2 size={14} aria-hidden /> Domínio ativo e pronto para links /r/…
                  </p>
                ) : (
                  <p className="inline-flex items-center gap-1.5 text-[12.5px] text-fg-2">
                    <AlertCircle size={14} aria-hidden /> A propagação DNS costuma levar alguns minutos.
                  </p>
                )}
                {canEdit && (
                  <button type="button" onClick={handleVerify} disabled={verifying} className={btn.subtle}>
                    <RefreshCw size={13} aria-hidden className={verifying ? "animate-spin" : ""} />
                    {verifying ? "Verificando DNS…" : "Verificar DNS"}
                  </button>
                )}
              </div>
            </div>
          )}

          {error && (
            <p role="alert" className="text-[13px] text-error-fg">
              {error}
            </p>
          )}
        </>
      )}
    </div>
  );
}
