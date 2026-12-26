"use client";

import { Calendar, Eye, EyeOff, Flag, Plus, Target, Trash2 } from "lucide-react";
import { useState, useTransition } from "react";
import { btn } from "@/components/ui/styles";
import { useToast } from "@/components/ui/Toast";
import {
  createDashboardAnnotation,
  createDashboardGoal,
  deleteDashboardAnnotation,
  deleteDashboardGoal,
  toggleAnnotationVisibility,
  toggleGoalVisibility,
} from "@/server/portal/actions";
import type { DashboardActuals } from "@/server/portal/queries";
import {
  ANNOTATION_CATEGORY_LABEL,
  computeGoalProgress,
  GOAL_METRIC_LABEL,
  GOAL_PERIOD_LABEL,
  type AnnotationCategory,
  type DashboardAnnotationDTO,
  type DashboardGoalDTO,
  type GoalMetricId,
  type GoalPeriod,
} from "./logic";

type Props = {
  dashboardId: string;
  initialAnnotations: DashboardAnnotationDTO[];
  initialGoals: DashboardGoalDTO[];
  actuals: DashboardActuals;
  canEdit: boolean;
};

function formatMetricValue(metric: GoalMetricId, value: number | null): string {
  if (value == null || !Number.isFinite(value)) return "—";
  if (metric === "spend" || metric === "revenue" || metric === "cpa") {
    return value.toLocaleString("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: metric === "cpa" ? 2 : 0 });
  }
  if (metric === "roas") return `${value.toFixed(2).replace(".", ",")}x`;
  if (metric === "ctr") return `${value.toFixed(2).replace(".", ",")}%`;
  return Math.round(value).toLocaleString("pt-BR");
}

export function PortalMilestonesAndGoals({
  dashboardId,
  initialAnnotations,
  initialGoals,
  actuals,
  canEdit,
}: Props) {
  const toast = useToast();
  const [annotations, setAnnotations] = useState(initialAnnotations);
  const [goals, setGoals] = useState(initialGoals);
  const [pending, startTransition] = useTransition();

  // Form estado: anotação
  const [showAnnForm, setShowAnnForm] = useState(false);
  const [eventDate, setEventDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [title, setTitle] = useState("");
  const [note, setNote] = useState("");
  const [category, setCategory] = useState<AnnotationCategory>("milestone");
  const [annVisible, setAnnVisible] = useState(true);

  // Form estado: meta
  const [showGoalForm, setShowGoalForm] = useState(false);
  const [metric, setMetric] = useState<GoalMetricId>("leads");
  const [goalLabel, setGoalLabel] = useState("");
  const [targetValue, setTargetValue] = useState("");
  const [period, setPeriod] = useState<GoalPeriod>("monthly");
  const [goalVisible, setGoalVisible] = useState(true);

  if (!canEdit && annotations.length === 0 && goals.length === 0) return null;

  const handleAddAnnotation = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    startTransition(async () => {
      const res = await createDashboardAnnotation({
        dashboardId,
        eventDate,
        title,
        note,
        category,
        visibleToClient: annVisible,
      });
      if (!res.ok) {
        toast.show(res.error);
        return;
      }
      setAnnotations((prev) => [res.annotation, ...prev]);
      setTitle("");
      setNote("");
      setShowAnnForm(false);
      toast.show("Marco adicionado à timeline.");
    });
  };

  const handleAddGoal = (e: React.FormEvent) => {
    e.preventDefault();
    const num = Number(targetValue);
    if (!Number.isFinite(num) || num <= 0) return;
    startTransition(async () => {
      const res = await createDashboardGoal({
        dashboardId,
        metric,
        label: goalLabel,
        targetValue: num,
        period,
        visibleToClient: goalVisible,
      });
      if (!res.ok) {
        toast.show(res.error);
        return;
      }
      setGoals((prev) => [res.goal, ...prev]);
      setGoalLabel("");
      setTargetValue("");
      setShowGoalForm(false);
      toast.show("Meta compartilhada criada.");
    });
  };

  return (
    <section aria-label="Metas compartilhadas e timeline de marcos" className="grid gap-4 lg:grid-cols-2">
      {/* Metas Compartilhadas */}
      <div className="rounded-card border border-line bg-card p-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h3 className="flex items-center gap-1.5 text-[14.5px] font-semibold text-fg">
            <Target size={15} className="text-accent" aria-hidden /> Metas Compartilhadas
          </h3>
          {canEdit && (
            <button type="button" onClick={() => setShowGoalForm((s) => !s)} className={`${btn.small} h-7 text-[12px]`}>
              <Plus size={13} aria-hidden /> Nova meta
            </button>
          )}
        </div>

        {canEdit && showGoalForm && (
          <form onSubmit={handleAddGoal} className="rounded-control border border-line bg-surface p-3 space-y-2.5 text-[12.5px]">
            <div className="grid gap-2 sm:grid-cols-2">
              <select
                value={metric}
                onChange={(e) => setMetric(e.target.value as GoalMetricId)}
                className="h-8 rounded-control border border-line bg-field px-2 text-fg"
              >
                {(Object.keys(GOAL_METRIC_LABEL) as GoalMetricId[]).map((m) => (
                  <option key={m} value={m}>{GOAL_METRIC_LABEL[m]}</option>
                ))}
              </select>
              <input
                type="number"
                step="any"
                min="0.01"
                required
                value={targetValue}
                onChange={(e) => setTargetValue(e.target.value)}
                placeholder="Valor alvo (ex.: 200)"
                className="h-8 rounded-control border border-line bg-field px-2 text-fg"
              />
            </div>
            <div className="grid gap-2 sm:grid-cols-2">
              <input
                type="text"
                value={goalLabel}
                onChange={(e) => setGoalLabel(e.target.value)}
                placeholder="Descrição opcional (ex.: Leads qualificados)"
                className="h-8 rounded-control border border-line bg-field px-2 text-fg"
              />
              <select
                value={period}
                onChange={(e) => setPeriod(e.target.value as GoalPeriod)}
                className="h-8 rounded-control border border-line bg-field px-2 text-fg"
              >
                {(Object.keys(GOAL_PERIOD_LABEL) as GoalPeriod[]).map((p) => (
                  <option key={p} value={p}>{GOAL_PERIOD_LABEL[p]}</option>
                ))}
              </select>
            </div>
            <div className="flex items-center justify-between gap-2">
              <label className="inline-flex items-center gap-1.5 text-[12px] text-fg-2">
                <input type="checkbox" checked={goalVisible} onChange={(e) => setGoalVisible(e.target.checked)} />
                Visível no Portal do Cliente
              </label>
              <button type="submit" disabled={pending} className={`${btn.primary} h-7 text-[12px]`}>
                Salvar meta
              </button>
            </div>
          </form>
        )}

        {goals.length === 0 ? (
          <p className="text-[12.5px] text-fg-2">Nenhuma meta compartilhada cadastrada para este dashboard.</p>
        ) : (
          <ul className="space-y-3">
            {goals.map((g) => {
              const prog = computeGoalProgress(g, actuals[g.metric]);
              const barColor =
                prog.status === "achieved"
                  ? "bg-emerald-500"
                  : prog.status === "on_track"
                    ? "bg-accent"
                    : prog.status === "behind"
                      ? "bg-amber-500"
                      : "bg-line";
              return (
                <li key={g.id} className="rounded-control border border-line/80 bg-surface p-3 space-y-1.5">
                  <div className="flex items-center justify-between gap-2 text-[13px]">
                    <div className="min-w-0">
                      <span className="font-semibold text-fg">{g.label || GOAL_METRIC_LABEL[g.metric]}</span>
                      <span className="ml-1.5 text-[11.5px] text-fg-2">({GOAL_PERIOD_LABEL[g.period]})</span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <span className="rounded-chip bg-card px-2 py-0.5 text-[11px] font-semibold text-fg tnum">
                        {prog.percent != null ? `${prog.percent}% · ${prog.statusLabel}` : prog.statusLabel}
                      </span>
                      {canEdit && (
                        <>
                          <button
                            type="button"
                            title={g.visibleToClient ? "Visível para o cliente (clique para ocultar)" : "Oculto do cliente (clique para exibir)"}
                            onClick={() =>
                              startTransition(async () => {
                                const next = !g.visibleToClient;
                                const res = await toggleGoalVisibility(g.id, next, dashboardId);
                                if (res.ok) setGoals((prev) => prev.map((x) => (x.id === g.id ? { ...x, visibleToClient: next } : x)));
                              })
                            }
                            className="p-1 text-fg-2 hover:text-fg"
                          >
                            {g.visibleToClient ? <Eye size={13} /> : <EyeOff size={13} />}
                          </button>
                          <button
                            type="button"
                            title="Remover meta"
                            onClick={() =>
                              startTransition(async () => {
                                const res = await deleteDashboardGoal(g.id, dashboardId);
                                if (res.ok) setGoals((prev) => prev.filter((x) => x.id !== g.id));
                              })
                            }
                            className="p-1 text-fg-2 hover:text-error-fg"
                          >
                            <Trash2 size={13} />
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                  <div className="h-2 w-full overflow-hidden rounded-full bg-card">
                    <div className={`h-full rounded-full ${barColor}`} style={{ width: `${prog.barPercent}%` }} />
                  </div>
                  <div className="flex justify-between text-[11.5px] text-fg-2 tnum">
                    <span>Realizado: <strong className="text-fg">{formatMetricValue(g.metric, prog.actualValue)}</strong></span>
                    <span>Alvo: <strong className="text-fg">{formatMetricValue(g.metric, g.targetValue)}</strong></span>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      {/* Timeline de Anotações e Marcos */}
      <div className="rounded-card border border-line bg-card p-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h3 className="flex items-center gap-1.5 text-[14.5px] font-semibold text-fg">
            <Flag size={15} className="text-accent" aria-hidden /> Timeline de Anotações e Marcos
          </h3>
          {canEdit && (
            <button type="button" onClick={() => setShowAnnForm((s) => !s)} className={`${btn.small} h-7 text-[12px]`}>
              <Plus size={13} aria-hidden /> Novo marco
            </button>
          )}
        </div>

        {canEdit && showAnnForm && (
          <form onSubmit={handleAddAnnotation} className="rounded-control border border-line bg-surface p-3 space-y-2.5 text-[12.5px]">
            <div className="grid gap-2 sm:grid-cols-2">
              <input
                type="date"
                required
                value={eventDate}
                onChange={(e) => setEventDate(e.target.value)}
                className="h-8 rounded-control border border-line bg-field px-2 text-fg"
              />
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as AnnotationCategory)}
                className="h-8 rounded-control border border-line bg-field px-2 text-fg"
              >
                {(Object.keys(ANNOTATION_CATEGORY_LABEL) as AnnotationCategory[]).map((c) => (
                  <option key={c} value={c}>{ANNOTATION_CATEGORY_LABEL[c]}</option>
                ))}
              </select>
            </div>
            <input
              type="text"
              required
              maxLength={140}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Título do marco (ex.: Troca de criativos + nova LP)"
              className="h-8 w-full rounded-control border border-line bg-field px-2 text-fg"
            />
            <textarea
              rows={2}
              maxLength={2000}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Detalhes opcionais para contextualizar o período..."
              className="w-full rounded-control border border-line bg-field p-2 text-fg"
            />
            <div className="flex items-center justify-between gap-2">
              <label className="inline-flex items-center gap-1.5 text-[12px] text-fg-2">
                <input type="checkbox" checked={annVisible} onChange={(e) => setAnnVisible(e.target.checked)} />
                Visível no Portal do Cliente
              </label>
              <button type="submit" disabled={pending} className={`${btn.primary} h-7 text-[12px]`}>
                Salvar marco
              </button>
            </div>
          </form>
        )}

        {annotations.length === 0 ? (
          <p className="text-[12.5px] text-fg-2">Nenhum marco registrado na timeline deste dashboard.</p>
        ) : (
          <ol className="relative space-y-3 border-l border-line pl-4">
            {annotations.map((a) => (
              <li key={a.id} className="relative text-[12.5px]">
                <span className="absolute -left-[21px] top-1.5 size-2.5 rounded-full bg-accent ring-4 ring-card" aria-hidden />
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="inline-flex items-center gap-1 text-[11px] font-medium text-fg-2 tnum">
                        <Calendar size={11} aria-hidden /> {a.eventDate.split("-").reverse().join("/")}
                      </span>
                      <span className="rounded-chip bg-accent-soft px-1.5 py-0.5 text-[10.5px] font-semibold text-accent">
                        {ANNOTATION_CATEGORY_LABEL[a.category]}
                      </span>
                      {canEdit && !a.visibleToClient && (
                        <span className="rounded-chip bg-surface px-1.5 py-0.5 text-[10.5px] text-fg-2">Interno</span>
                      )}
                    </div>
                    <p className="mt-0.5 font-semibold text-fg">{a.title}</p>
                    {a.note && <p className="mt-0.5 whitespace-pre-wrap text-fg-2">{a.note}</p>}
                  </div>
                  {canEdit && (
                    <div className="flex shrink-0 items-center gap-1">
                      <button
                        type="button"
                        title={a.visibleToClient ? "Visível para o cliente" : "Interno (oculto do cliente)"}
                        onClick={() =>
                          startTransition(async () => {
                            const next = !a.visibleToClient;
                            const res = await toggleAnnotationVisibility(a.id, next, dashboardId);
                            if (res.ok) setAnnotations((prev) => prev.map((x) => (x.id === a.id ? { ...x, visibleToClient: next } : x)));
                          })
                        }
                        className="p-1 text-fg-2 hover:text-fg"
                      >
                        {a.visibleToClient ? <Eye size={13} /> : <EyeOff size={13} />}
                      </button>
                      <button
                        type="button"
                        title="Remover marco"
                        onClick={() =>
                          startTransition(async () => {
                            const res = await deleteDashboardAnnotation(a.id, dashboardId);
                            if (res.ok) setAnnotations((prev) => prev.filter((x) => x.id !== a.id));
                          })
                        }
                        className="p-1 text-fg-2 hover:text-error-fg"
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                  )}
                </div>
              </li>
            ))}
          </ol>
        )}
      </div>
      {toast.node}
    </section>
  );
}
