"use client";

// Página pública didática (/conectar/[token]) para o cliente conectar suas contas
// sem login no Vyzualize, com white-label da agência (logo, nome, cor primária).

import { Check, CheckCircle2, CircleAlert, Copy, ExternalLink, Eye, KeyRound, Lock, PlugZap, ShieldCheck } from "lucide-react";
import { useState } from "react";
import { PlatformIcon } from "@/components/brand/PlatformIcon";
import type { PublicBrand } from "@/server/share/public";
import { PROVIDERS, type ProviderId } from "./providers";
import { formatTokenGuideForWhatsApp, PLAIN_FIELDS, tokenGuide } from "./token-connect";

type Props = {
  token: string;
  clientName: string;
  expiresAt: string;
  allowedProviders: ProviderId[];
  loginReady: ProviderId[];
  tokenReady: ProviderId[];
  connectedProviders: ProviderId[];
  brand: PublicBrand;
  banner?: { kind: "connected" | "error"; provider?: ProviderId; message: string } | null;
};

function BrandHeader({ brand }: { brand: PublicBrand }) {
  const name = brand.name?.trim() || "Vyzualize";
  const initials = name
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() ?? "")
    .join("");
  return (
    <div className="flex items-center gap-3">
      {brand.logoUrl ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={brand.logoUrl} alt={name} className="h-9 max-w-[160px] object-contain" />
      ) : (
        <span
          className="inline-flex size-9 items-center justify-center rounded-control text-[13px] font-bold text-white"
          style={{ backgroundColor: brand.color || "var(--accent)" }}
        >
          {initials || "VZ"}
        </span>
      )}
      <div className="min-w-0">
        <p className="truncate text-[15px] font-semibold text-fg">{name}</p>
        <p className="text-[12px] text-fg-2">Conexão segura de contas</p>
      </div>
    </div>
  );
}

function PublicTokenForm({
  token,
  provider,
  onSuccess,
  onCancel,
}: {
  token: string;
  provider: ProviderId;
  onSuccess: () => void;
  onCancel: () => void;
}) {
  const guide = tokenGuide(provider);
  const [fields, setFields] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [copiedGuide, setCopiedGuide] = useState(false);

  if (!guide) return null;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setErr(null);
    try {
      const res = await fetch(`/api/integrations/client-invite/${encodeURIComponent(token)}/token`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ provider, fields }),
      });
      const data = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string };
      if (!res.ok || !data.ok) {
        setErr(data.error || "Não foi possível validar os dados informados.");
      } else {
        onSuccess();
      }
    } catch {
      setErr("Erro de conexão. Tente novamente em instantes.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="mt-4 space-y-4 rounded-control border border-line bg-bg p-4">
      <div className="space-y-2">
        <p className="text-[14px] font-semibold text-fg">{guide.title}</p>
        <p className="text-[13px] leading-relaxed text-fg-2">{guide.intro}</p>
        <button
          type="button"
          onClick={() => {
            void navigator.clipboard?.writeText(formatTokenGuideForWhatsApp(guide)).then(() => {
              setCopiedGuide(true);
              setTimeout(() => setCopiedGuide(false), 2000);
            });
          }}
          className="inline-flex h-8 items-center gap-1.5 rounded-control border border-line bg-card px-2.5 text-[12px] font-medium text-fg-2 hover:border-accent hover:text-fg"
        >
          {copiedGuide ? <Check size={13} aria-hidden /> : <Copy size={13} aria-hidden />}
          {copiedGuide ? "Copiado para o WhatsApp!" : "Copiar passo a passo (WhatsApp)"}
        </button>
      </div>
      <ol className="space-y-2 text-[12.5px] leading-relaxed text-fg-2">
        {guide.steps.map((s, idx) => (
          <li key={s.title} className="flex gap-2">
            <span className="font-semibold text-fg">{idx + 1}.</span>
            <span className="space-y-1">
              <span>
                <strong className="font-medium text-fg">{s.title}:</strong> {s.text}
              </span>
              {s.link && (
                <a
                  href={s.link.href}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-[12px] font-semibold text-accent hover:underline"
                >
                  {s.link.label} <ExternalLink size={12} aria-hidden />
                </a>
              )}
            </span>
          </li>
        ))}
      </ol>
      <div className="space-y-3">
        {guide.fields.map((f) => (
          <label key={f.name} className="block space-y-1">
            <span className="text-[12.5px] font-medium text-fg">{f.label}</span>
            <input
              type={PLAIN_FIELDS.has(f.name) ? "text" : "password"}
              value={fields[f.name] ?? ""}
              onChange={(e) => setFields((prev) => ({ ...prev, [f.name]: e.target.value }))}
              placeholder={f.placeholder}
              required
              autoComplete="off"
              className="h-10 w-full rounded-control border border-line bg-field px-3 text-[13.5px] text-fg outline-none focus-visible:border-accent focus-visible:ring-1 focus-visible:ring-accent"
            />
            {f.hint && <span className="block text-[11.5px] text-fg-2">{f.hint}</span>}
          </label>
        ))}
      </div>
      {err && (
        <p role="alert" className="rounded-control bg-error-soft px-3 py-2 text-[12.5px] text-error-fg">
          {err}
        </p>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="submit"
          disabled={busy}
          className="inline-flex h-9 items-center justify-center rounded-control bg-accent px-4 text-[13px] font-semibold text-on-accent hover:opacity-90 disabled:opacity-50"
        >
          {busy ? "Validando…" : "Conectar conta"}
        </button>
        <button
          type="button"
          onClick={onCancel}
          className="inline-flex h-9 items-center justify-center rounded-control border border-line px-3 text-[13px] text-fg-2 hover:text-fg"
        >
          Cancelar
        </button>
      </div>
    </form>
  );
}

export function ClientConnectPage({
  token,
  clientName,
  expiresAt,
  allowedProviders,
  loginReady,
  tokenReady,
  connectedProviders: initialConnected,
  brand,
  banner,
}: Props) {
  const [connected, setConnected] = useState<ProviderId[]>(initialConnected);
  const [openTokenFor, setOpenTokenFor] = useState<ProviderId | null>(null);
  const [localSuccess, setLocalSuccess] = useState<string | null>(null);

  const expiresLabel = new Date(expiresAt).toLocaleDateString("pt-BR", {
    day: "2-digit",
    month: "long",
    year: "numeric",
  });
  const accentStyle = brand.color ? ({ "--accent": brand.color } as React.CSSProperties) : undefined;

  return (
    <div style={accentStyle} className="min-h-dvh bg-bg text-fg">
      <header className="border-b border-line bg-card">
        <div className="mx-auto flex max-w-[780px] items-center justify-between gap-4 px-4 py-4 sm:px-6">
          <BrandHeader brand={brand} />
          <span className="inline-flex items-center gap-1.5 rounded-chip border border-line px-2.5 py-1 text-[12px] text-fg-2">
            <Lock size={12} aria-hidden /> Somente leitura
          </span>
        </div>
      </header>

      <main className="mx-auto max-w-[780px] space-y-6 px-4 py-8 sm:px-6 sm:py-10">
        <section className="space-y-2">
          <p className="text-[12px] font-semibold tracking-wide text-accent uppercase">Convite de conexão</p>
          <h1 className="text-[24px] leading-tight font-bold tracking-[-0.02em] sm:text-[28px]">
            Conecte as contas de {clientName}
          </h1>
          <p className="text-[14.5px] leading-relaxed text-fg-2">
            A equipe da <strong className="font-medium text-fg">{brand.name || "sua agência"}</strong> solicitou acesso de leitura às plataformas abaixo para montar e atualizar seus relatórios automaticamente.
          </p>
        </section>

        <section className="grid gap-3 sm:grid-cols-3">
          <div className="rounded-card border border-line bg-card p-3.5">
            <Eye size={17} className="text-accent" aria-hidden />
            <p className="mt-2 text-[13px] font-semibold text-fg">Apenas leitura</p>
            <p className="mt-0.5 text-[12px] leading-snug text-fg-2">
              Nunca criamos anúncios, não alteramos campanhas e não mexemos no seu orçamento.
            </p>
          </div>
          <div className="rounded-card border border-line bg-card p-3.5">
            <ShieldCheck size={17} className="text-accent" aria-hidden />
            <p className="mt-2 text-[13px] font-semibold text-fg">Sem compartilhar senha</p>
            <p className="mt-0.5 text-[12px] leading-snug text-fg-2">
              Você autoriza direto na tela oficial da plataforma, com criptografia de ponta a ponta.
            </p>
          </div>
          <div className="rounded-card border border-line bg-card p-3.5">
            <Lock size={17} className="text-accent" aria-hidden />
            <p className="mt-2 text-[13px] font-semibold text-fg">Controle total</p>
            <p className="mt-0.5 text-[12px] leading-snug text-fg-2">
              Você pode revogar o acesso a qualquer momento nas configurações da sua conta.
            </p>
          </div>
        </section>

        {(banner || localSuccess) && (
          <div
            role="status"
            className={`flex items-start gap-2.5 rounded-card border p-3.5 text-[13.5px] ${
              banner?.kind === "error"
                ? "border-error-fg/30 bg-error-soft text-error-fg"
                : "border-accent/40 bg-accent-soft/40 text-fg"
            }`}
          >
            {banner?.kind === "error" ? (
              <CircleAlert size={18} className="mt-0.5 shrink-0" aria-hidden />
            ) : (
              <CheckCircle2 size={18} className="mt-0.5 shrink-0 text-accent" aria-hidden />
            )}
            <p>{localSuccess ?? banner?.message}</p>
          </div>
        )}

        <section className="space-y-3">
          <h2 className="text-[15px] font-semibold text-fg">Plataformas solicitadas</h2>
          <ul className="space-y-3">
            {allowedProviders.map((pid) => {
              const info = PROVIDERS[pid];
              const isConnected = connected.includes(pid);
              const canOAuth = loginReady.includes(pid);
              const canToken = tokenReady.includes(pid);
              return (
                <li key={pid} className="rounded-card border border-line bg-card p-4 shadow-card">
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                    <div className="flex min-w-0 items-start gap-3">
                      <PlatformIcon id={pid} size={24} className="mt-0.5 shrink-0" />
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="text-[15px] font-semibold text-fg">{info.name}</p>
                          {isConnected && (
                            <span className="inline-flex items-center gap-1 rounded-chip bg-accent-soft px-2 py-0.5 text-[11.5px] font-semibold text-accent">
                              <CheckCircle2 size={12} aria-hidden /> Conectado
                            </span>
                          )}
                        </div>
                        <p className="mt-0.5 text-[12.5px] text-fg-2">
                          {info.permissions[0]?.label ?? "Leitura de métricas e relatórios."}
                        </p>
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      {canOAuth && (
                        <a
                          href={`/api/integrations/client-invite/${encodeURIComponent(token)}/start?provider=${pid}`}
                          className="inline-flex h-9 items-center gap-1.5 rounded-control bg-accent px-3.5 text-[13px] font-semibold text-on-accent hover:opacity-90"
                        >
                          <PlugZap size={15} aria-hidden />
                          {isConnected ? "Reconectar" : "Conectar em 1 clique"}
                        </a>
                      )}
                      {canToken && (
                        <button
                          type="button"
                          onClick={() => setOpenTokenFor((cur) => (cur === pid ? null : pid))}
                          className="inline-flex h-9 items-center gap-1.5 rounded-control border border-line bg-bg px-3 text-[13px] font-medium text-fg hover:border-accent"
                        >
                          <KeyRound size={14} aria-hidden />
                          {canOAuth ? "Usar token" : "Conectar por token"}
                        </button>
                      )}
                    </div>
                  </div>
                  {openTokenFor === pid && (
                    <PublicTokenForm
                      token={token}
                      provider={pid}
                      onSuccess={() => {
                        setConnected((prev) => (prev.includes(pid) ? prev : [...prev, pid]));
                        setOpenTokenFor(null);
                        setLocalSuccess(`${info.name} conectado com sucesso! Você já pode fechar esta página ou conectar as demais plataformas.`);
                      }}
                      onCancel={() => setOpenTokenFor(null)}
                    />
                  )}
                </li>
              );
            })}
          </ul>
        </section>

        <footer className="border-t border-line pt-4 text-[12px] text-fg-2">
          <p>Este link expira em {expiresLabel}.</p>
          {!brand.hideVyz && <p className="mt-1">Tecnologia de conexão segura Vyzualize.</p>}
        </footer>
      </main>
    </div>
  );
}
