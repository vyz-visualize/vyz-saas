"use client";

// Estúdio didático de White-Label: guia passo a passo (1 a 5) + prévia ao vivo em tempo real
// mostrando exatamente como o cliente vê o relatório no link compartilhado (/r/[token]) e no PDF.

import { AlertTriangle, Check, Eye, FileText, Globe, ImageOff, Sparkles } from "lucide-react";
import { useState, useTransition } from "react";
import { ColorField } from "@/components/ui/ColorField";
import { Switch } from "@/components/ui/controls";
import { FileInput } from "@/components/ui/FileInput";
import { Badge, TextField } from "@/components/ui/kit";
import { btn } from "@/components/ui/styles";
import { DASHBOARD_CREDIT } from "@/features/dashboards/logo";
import { removeBrandLogo, updateWorkspace, uploadBrandLogo } from "@/server/workspace/actions";
import { LOGO_ACCEPT, logoProblem } from "./logo";
import { BRAND_COLOR_PRESETS, brandColorContrastWarning, brandInitials } from "./whitelabel";
import { CustomDomainCard } from "./CustomDomainCard";
import { useWorkspaceSession } from "./WorkspaceProvider";

type Notify = (msg: string) => void;

type WhiteLabelStudioProps = {
  canEdit: boolean;
  canHideVyz: boolean;
  notify: Notify;
};

function StepBadge({ n }: { n: number }) {
  return (
    <span
      aria-hidden
      className="inline-flex size-6 shrink-0 items-center justify-center rounded-full bg-accent text-[12px] font-bold text-on-accent tnum"
    >
      {n}
    </span>
  );
}

export function WhiteLabelStudio({ canEdit, canHideVyz, notify }: WhiteLabelStudioProps) {
  const { workspace, access } = useWorkspaceSession();
  const [brandName, setBrandName] = useState(workspace.name);
  const [liveColor, setLiveColor] = useState(workspace.brandColor);
  const [liveHideVyz, setLiveHideVyz] = useState(workspace.hideVyzBrand);

  const [applyLink, setApplyLink] = useState(true);
  const [applyPdf, setApplyPdf] = useState(true);
  const [applyHeader, setApplyHeader] = useState(true);
  const [previewMode, setPreviewMode] = useState<"link" | "pdf">("link");

  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const contrastWarning = brandColorContrastWarning(liveColor);
  const displayBrandName = brandName.trim() || workspace.name || "Sua Agência";
  const nameDirty = brandName.trim().length > 0 && brandName.trim() !== workspace.name;
  const activeChannelBranded = previewMode === "link" ? applyLink : applyPdf;
  const previewAccent = activeChannelBranded ? liveColor : "#4B5320";

  const run = (task: () => Promise<{ ok: boolean; error?: { message: string } }>, done: string) =>
    start(async () => {
      setError(null);
      try {
        const res = await task();
        if (!res.ok) return setError(res.error?.message ?? "Não deu certo. Tente de novo.");
        notify(done);
      } catch {
        setError("Não foi possível enviar o arquivo. Tente uma imagem menor.");
      }
    });

  const handleSaveName = () => {
    const trimmed = brandName.trim();
    if (!trimmed) return;
    run(() => updateWorkspace({ name: trimmed }), "Nome da marca salvo.");
  };

  const handleColorChange = (hex: string) => {
    setLiveColor(hex);
    if (!canEdit) return;
    run(() => updateWorkspace({ brandColor: hex }), "Cor principal salva.");
  };

  const handleHideVyzChange = (hide: boolean) => {
    setLiveHideVyz(hide);
    if (!canEdit) return;
    run(
      () => updateWorkspace({ hideVyzBrand: hide }),
      hide ? "Marca Vyzualize oculta nos relatórios." : "Rodapé Vyzualize exibido novamente.",
    );
  };

  const handleUpload = (file: File) => {
    const problem = logoProblem(file);
    if (problem) return setError(problem);
    const form = new FormData();
    form.set("logo", file);
    run(() => uploadBrandLogo(form), "Logo enviado.");
  };

  return (
    <div className="space-y-6" aria-busy={pending}>
      <div className="flex flex-wrap items-start justify-between gap-3 rounded-control border border-line bg-surface-2/60 p-4">
        <div className="flex min-w-0 items-start gap-3">
          <span className="inline-flex size-8 shrink-0 items-center justify-center rounded-full bg-accent-soft text-accent">
            <Sparkles size={16} aria-hidden />
          </span>
          <div className="min-w-0">
            <p className="text-[14px] font-semibold text-fg">Sua marca na frente, Vyzualize nos bastidores</p>
            <p className="mt-0.5 text-[13px] leading-relaxed text-fg-2">
              Quando você compartilha um link ou PDF, seu cliente vê a marca da sua agência — nome, logo e cor — em vez da Vyzualize.
            </p>
          </div>
        </div>
        {canHideVyz && <Badge tone="ok">Incluso no seu plano</Badge>}
      </div>

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1.15fr)_minmax(0,0.85fr)] xl:items-start">
        <ol className="space-y-5">
          <li className="rounded-card border border-line bg-bg/40 p-4">
            <div className="flex items-start gap-3">
              <StepBadge n={1} />
              <div className="min-w-0 flex-1 space-y-2.5">
                <div>
                  <h3 className="text-[14.5px] font-semibold text-fg">Nome da sua marca ou agência</h3>
                  <p className="mt-0.5 text-[12.5px] leading-relaxed text-fg-2">
                    Aparece no cabeçalho do relatório quando não há logo e identifica sua organização nos links enviados ao cliente.
                  </p>
                </div>
                <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
                  <div className="min-w-0 flex-1">
                    <TextField
                      label="Nome exibido ao cliente"
                      value={brandName}
                      onChange={(v) => setBrandName(v.slice(0, 80))}
                      placeholder="Ex.: Agência Impulso Digital"
                      disabled={!canEdit || pending}
                    />
                  </div>
                  {canEdit && (
                    <button
                      type="button"
                      disabled={!nameDirty || pending}
                      onClick={handleSaveName}
                      className={`${btn.small} h-10 shrink-0 disabled:opacity-50`}
                    >
                      Salvar nome
                    </button>
                  )}
                </div>
              </div>
            </div>
          </li>

          <li className="rounded-card border border-line bg-bg/40 p-4">
            <div className="flex items-start gap-3">
              <StepBadge n={2} />
              <div className="min-w-0 flex-1 space-y-3">
                <div>
                  <h3 className="text-[14.5px] font-semibold text-fg">Logo da agência</h3>
                  <p className="mt-0.5 text-[12.5px] leading-relaxed text-fg-2">
                    Recomendamos PNG ou SVG com fundo transparente em proporção horizontal (ex.: 400×120 px). Sem logo? Mostramos o nome da sua agência em destaque.
                  </p>
                </div>
                <div className="grid gap-3 sm:grid-cols-[156px_1fr] sm:items-center">
                  <div className="flex h-[92px] items-center justify-center rounded-control border border-line bg-card p-3">
                    {workspace.brandLogoUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element -- logo do Storage, tamanho livre
                      <img src={workspace.brandLogoUrl} alt={`Logo de ${displayBrandName}`} className="max-h-full max-w-full object-contain" />
                    ) : (
                      <span className="flex flex-col items-center gap-1 text-[11.5px] text-fg-2">
                        <ImageOff size={18} aria-hidden /> Sem logo
                      </span>
                    )}
                  </div>
                  {canEdit ? (
                    <div className="space-y-2">
                      <FileInput label="Enviar imagem" hint="PNG, JPG ou WebP · até 2 MB" accept={LOGO_ACCEPT} onFile={handleUpload} compact />
                      {workspace.brandLogoUrl && (
                        <button
                          type="button"
                          className={`${btn.quiet} h-8 px-2 text-[12.5px]`}
                          disabled={pending}
                          onClick={() => run(removeBrandLogo, "Logo removido.")}
                        >
                          Remover logo
                        </button>
                      )}
                    </div>
                  ) : (
                    <p className="text-[13px] text-fg-2">Apenas admins podem trocar o logo.</p>
                  )}
                </div>
              </div>
            </div>
          </li>

          <li className="rounded-card border border-line bg-bg/40 p-4">
            <div className="flex items-start gap-3">
              <StepBadge n={3} />
              <div className="min-w-0 flex-1 space-y-3">
                <div>
                  <h3 className="text-[14.5px] font-semibold text-fg">Cor principal</h3>
                  <p className="mt-0.5 text-[12.5px] leading-relaxed text-fg-2">
                    Dá o tom dos destaques, gráficos e botões do painel que o seu cliente abre. Escolha uma sugestão rápida ou personalize o código hexadecimal.
                  </p>
                </div>
                <div className="flex flex-wrap gap-2" role="group" aria-label="Paleta de cores sugeridas">
                  {BRAND_COLOR_PRESETS.map((preset) => {
                    const selected = liveColor.toUpperCase() === preset.hex.toUpperCase();
                    return (
                      <button
                        key={preset.hex}
                        type="button"
                        disabled={!canEdit || pending}
                        onClick={() => handleColorChange(preset.hex)}
                        className={`inline-flex items-center gap-1.5 rounded-chip border px-2.5 py-1 text-[12px] font-medium transition-colors ${
                          selected ? "border-fg bg-card text-fg shadow-xs" : "border-line bg-card/60 text-fg-2 hover:border-fg-2 hover:text-fg"
                        } disabled:opacity-60`}
                      >
                        <span
                          aria-hidden
                          className="inline-flex size-3.5 items-center justify-center rounded-full"
                          style={{ background: preset.hex }}
                        >
                          {selected && <Check size={10} className="text-white" strokeWidth={3} />}
                        </span>
                        {preset.name}
                      </button>
                    );
                  })}
                </div>
                {canEdit ? (
                  <ColorField label="Cor personalizada" value={liveColor} onChange={handleColorChange} />
                ) : (
                  <p className="text-[13px]">
                    Cor atual:{" "}
                    <span className="inline-block size-3 rounded-[3px] align-middle" style={{ background: liveColor }} />{" "}
                    {liveColor.toUpperCase()}
                  </p>
                )}
                {contrastWarning && (
                  <p role="alert" className="flex items-start gap-2 rounded-control border border-warning/40 bg-warning-soft/60 px-3 py-2 text-[12.5px] leading-snug text-fg">
                    <AlertTriangle size={15} aria-hidden className="mt-0.5 shrink-0 text-warning-fg" />
                    <span>{contrastWarning}</span>
                  </p>
                )}
              </div>
            </div>
          </li>

          <li className="rounded-card border border-line bg-bg/40 p-4">
            <div className="flex items-start gap-3">
              <StepBadge n={4} />
              <div className="min-w-0 flex-1 space-y-3">
                <div>
                  <h3 className="text-[14.5px] font-semibold text-fg">Onde sua marca aparece</h3>
                  <p className="mt-0.5 text-[12.5px] leading-relaxed text-fg-2">
                    Veja abaixo os três pontos onde o seu cliente enxerga sua identidade visual (alterne para testar na prévia ao lado).
                  </p>
                </div>
                <div className="space-y-3">
                  <Switch
                    label="Link compartilhado (/r/[token])"
                    hint="Quando o cliente abre o link interativo no navegador ou celular."
                    checked={applyLink}
                    onChange={setApplyLink}
                  />
                  <Switch
                    label="PDF exportado"
                    hint="No cabeçalho, destaques e rodapé do arquivo baixado para enviar."
                    checked={applyPdf}
                    onChange={setApplyPdf}
                  />
                  <Switch
                    label="Cabeçalho do painel do cliente"
                    hint="Mostra seu logo (ou o nome da agência) no topo do relatório."
                    checked={applyHeader}
                    onChange={setApplyHeader}
                  />
                </div>
              </div>
            </div>
          </li>

          <li className="rounded-card border border-line bg-bg/40 p-4">
            <div className="flex items-start gap-3">
              <StepBadge n={5} />
              <div className="min-w-0 flex-1 space-y-2.5">
                <div>
                  <h3 className="text-[14.5px] font-semibold text-fg">Rodapé &ldquo;Feito com Vyzualize&rdquo;</h3>
                  <p className="mt-0.5 text-[12.5px] leading-relaxed text-fg-2">
                    Ative para remover qualquer menção à Vyzualize nos links compartilhados, no app do cliente e nos PDFs exportados.
                  </p>
                </div>
                <Switch
                  label="Ocultar a marca Vyzualize"
                  hint={
                    liveHideVyz
                      ? "Oculto: seu cliente vê apenas a marca da sua agência."
                      : "Visível: exibe um crédito discreto da Vyzualize no rodapé."
                  }
                  checked={liveHideVyz}
                  disabled={!canEdit || !canHideVyz || pending}
                  onChange={handleHideVyzChange}
                />
              </div>
            </div>
          </li>
        </ol>

        <aside aria-label="Prévia ao vivo do relatório do cliente" className="xl:sticky xl:top-6">
          <div className="rounded-card border border-line bg-surface-2/50 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="flex items-center gap-1.5 text-[13px] font-semibold text-fg">
                <Eye size={15} aria-hidden className="text-accent" />
                Prévia ao vivo · como o cliente vê
              </p>
              <div className="inline-flex rounded-chip border border-line bg-card p-0.5 text-[11.5px] font-medium">
                <button
                  type="button"
                  onClick={() => setPreviewMode("link")}
                  className={`inline-flex items-center gap-1 rounded-chip px-2.5 py-1 transition-colors ${
                    previewMode === "link" ? "bg-fg text-bg" : "text-fg-2 hover:text-fg"
                  }`}
                >
                  <Globe size={12} aria-hidden /> Link
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewMode("pdf")}
                  className={`inline-flex items-center gap-1 rounded-chip px-2.5 py-1 transition-colors ${
                    previewMode === "pdf" ? "bg-fg text-bg" : "text-fg-2 hover:text-fg"
                  }`}
                >
                  <FileText size={12} aria-hidden /> PDF
                </button>
              </div>
            </div>

            <div className="mt-3 overflow-hidden rounded-[12px] border border-line bg-card shadow-card">
              <div className="flex items-center justify-between border-b border-line bg-surface-2/70 px-3 py-2 text-[11px] text-fg-2">
                {previewMode === "link" ? (
                  <>
                    <span className="flex items-center gap-1">
                      <span className="size-2 rounded-full bg-line" />
                      <span className="size-2 rounded-full bg-line" />
                      <span className="size-2 rounded-full bg-line" />
                    </span>
                    <span className="truncate rounded-full bg-card px-2.5 py-0.5 font-mono text-[10.5px]">
                      relatorio/r/cliente-exemplo
                    </span>
                    <span className="w-6" />
                  </>
                ) : (
                  <>
                    <span className="font-medium text-fg">Relatorio-Mensal.pdf</span>
                    <span>Página 1 de 1</span>
                  </>
                )}
              </div>

              <div className="h-1.5 w-full transition-colors" style={{ background: previewAccent }} />

              <div className="space-y-4 p-4">
                {applyHeader && (
                  <div className="flex items-center justify-between gap-3 border-b border-line pb-3">
                    {activeChannelBranded && workspace.brandLogoUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element -- prévia ao vivo do logo
                      <img src={workspace.brandLogoUrl} alt={displayBrandName} className="h-7 w-auto max-w-[140px] object-contain" />
                    ) : (
                      <div className="flex min-w-0 items-center gap-2">
                        <span
                          className="inline-flex size-7 shrink-0 items-center justify-center rounded-control text-[11px] font-bold text-white transition-colors"
                          style={{ background: previewAccent }}
                        >
                          {brandInitials(displayBrandName)}
                        </span>
                        <span className="truncate text-[13.5px] font-bold tracking-[-0.01em] text-fg">
                          {displayBrandName}
                        </span>
                      </div>
                    )}
                    <span
                      className="shrink-0 rounded-chip px-2 py-0.5 text-[10.5px] font-semibold text-white transition-colors"
                      style={{ background: previewAccent }}
                    >
                      Últimos 30 dias
                    </span>
                  </div>
                )}

                <div>
                  <p className="text-[11px] font-medium uppercase tracking-wider text-fg-2">Relatório de Performance</p>
                  <p className="text-[15px] font-bold tracking-[-0.015em] text-fg">Cliente Exemplo · Visão Geral</p>
                </div>

                <div className="grid grid-cols-3 gap-2">
                  {[
                    { label: "Investido", value: "R$ 12,4k" },
                    { label: "Conversões", value: "384" },
                    { label: "ROAS", value: "5,4x" },
                  ].map((kpi) => (
                    <div key={kpi.label} className="rounded-control border border-line bg-bg/60 p-2.5">
                      <p className="text-[10.5px] text-fg-2">{kpi.label}</p>
                      <p className="mt-0.5 text-[14px] font-bold text-fg tnum">{kpi.value}</p>
                      <div className="mt-1.5 h-1 w-8 rounded-full transition-colors" style={{ background: previewAccent }} />
                    </div>
                  ))}
                </div>

                <div className="rounded-control border border-line bg-bg/40 p-3">
                  <p className="text-[11px] font-medium text-fg-2">Evolução semanal</p>
                  <div className="mt-2 flex h-12 items-end gap-1.5">
                    {[38, 52, 46, 68, 62, 84, 96].map((h, i) => (
                      <div
                        key={i}
                        className="flex-1 rounded-t-[4px] transition-all"
                        style={{
                          height: `${h}%`,
                          background: previewAccent,
                          opacity: i === 6 ? 1 : 0.3 + i * 0.08,
                        }}
                      />
                    ))}
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2 border-t border-line pt-2.5 text-[11px] text-fg-2">
                  <span>{previewMode === "link" ? "Somente leitura" : `Gerado por ${displayBrandName}`}</span>
                  {!liveHideVyz ? (
                    <span className="font-medium">{DASHBOARD_CREDIT}</span>
                  ) : (
                    <span className="font-medium text-fg">{displayBrandName}</span>
                  )}
                </div>
              </div>
            </div>

            <p className="mt-2.5 text-[11.5px] leading-relaxed text-fg-2">
              {liveHideVyz
                ? "Marca Vyzualize oculta: seu cliente vê apenas o nome, o logo e a cor da sua agência."
                : "Dica: ative o passo 5 se quiser esconder o crédito da Vyzualize no rodapé."}
            </p>
          </div>
        </aside>
      </div>

      <CustomDomainCard canEdit={canEdit} hasWhiteLabel={!!access.hasAccess && !!access.entitlements?.whiteLabel} notify={notify} />

      {pending && <p className="text-[13px] text-fg-2">Salvando alterações…</p>}
      {error && (
        <p role="alert" className="text-[13px] text-error-fg">
          {error}
        </p>
      )}
    </div>
  );
}
