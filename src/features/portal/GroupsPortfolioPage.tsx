"use client";

import { Building2, Plus, Trash2, Trophy } from "lucide-react";
import Link from "next/link";
import { useMemo, useState, useTransition } from "react";
import { PageHeader } from "@/components/ui/kit";
import { btn } from "@/components/ui/styles";
import { useToast } from "@/components/ui/Toast";
import { createProjectGroup, deleteProjectGroup } from "@/server/portal/actions";
import type { GroupsPortfolioData } from "@/server/portal/queries";
import { consolidateGroupUnits, rankGroupUnits, type UnitRankSort } from "./logic";

const brl = (v: number) =>
  v.toLocaleString("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 });
const brl2 = (v: number) =>
  v.toLocaleString("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 2 });

export function GroupsPortfolioPage({ data, canEdit }: { data: GroupsPortfolioData; canEdit: boolean }) {
  const toast = useToast();
  const [groups, setGroups] = useState(data.groups);
  const [selectedGroupId, setSelectedGroupId] = useState<string>("all");
  const [sortBy, setSortBy] = useState<UnitRankSort>("spend");
  const [showCreate, setShowCreate] = useState(false);
  const [newName, setNewName] = useState("");
  const [newDesc, setNewDesc] = useState("");
  const [pickedProjects, setPickedProjects] = useState<string[]>([]);
  const [pending, startTransition] = useTransition();

  const activeUnits = useMemo(() => {
    if (selectedGroupId === "all") return data.units;
    const g = groups.find((x) => x.id === selectedGroupId);
    if (!g) return data.units;
    const set = new Set(g.projectIds);
    return data.units.filter((u) => set.has(u.projectId));
  }, [data.units, groups, selectedGroupId]);

  const consolidated = useMemo(() => consolidateGroupUnits(activeUnits), [activeUnits]);
  const ranked = useMemo(() => rankGroupUnits(activeUnits, sortBy), [activeUnits, sortBy]);

  const toggleProject = (pid: string) =>
    setPickedProjects((prev) => (prev.includes(pid) ? prev.filter((x) => x !== pid) : [...prev, pid]));

  const handleCreateGroup = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim()) return;
    startTransition(async () => {
      const res = await createProjectGroup({
        name: newName,
        description: newDesc,
        projectIds: pickedProjects,
      });
      if (!res.ok) {
        toast.show(res.error);
        return;
      }
      const created = { id: res.groupId, name: newName.trim(), description: newDesc.trim(), projectIds: [...pickedProjects] };
      setGroups((prev) => [created, ...prev]);
      setSelectedGroupId(created.id);
      setNewName("");
      setNewDesc("");
      setPickedProjects([]);
      setShowCreate(false);
      toast.show("Grupo de unidades criado.");
    });
  };

  const handleDeleteGroup = (groupId: string) => {
    startTransition(async () => {
      const res = await deleteProjectGroup(groupId);
      if (!res.ok) {
        toast.show(res.error);
        return;
      }
      setGroups((prev) => prev.filter((g) => g.id !== groupId));
      if (selectedGroupId === groupId) setSelectedGroupId("all");
      toast.show("Grupo removido.");
    });
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <PageHeader
          title="Grupos e Franquias"
          text={`Visão consolidada dos últimos ${data.days} dias entre unidades, clientes ou redes de franquias.`}
        />
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-control border border-line bg-card p-0.5 text-[12.5px]">
            {[7, 30, 90].map((d) => (
              <Link
                key={d}
                href={`/painel/grupos?dias=${d}`}
                className={`rounded-[6px] px-2.5 py-1 font-medium ${data.days === d ? "bg-accent text-on-accent" : "text-fg-2 hover:text-fg"}`}
              >
                {d}d
              </Link>
            ))}
          </div>
          {canEdit && (
            <button type="button" onClick={() => setShowCreate((s) => !s)} className={btn.primary}>
              <Plus size={14} aria-hidden /> Novo grupo
            </button>
          )}
        </div>
      </div>

      {canEdit && showCreate && (
        <form onSubmit={handleCreateGroup} className="rounded-card border border-line bg-card p-4 space-y-3">
          <h2 className="text-[14.5px] font-semibold text-fg">Agrupar unidades / franquias</h2>
          <div className="grid gap-3 sm:grid-cols-2">
            <input
              type="text"
              required
              maxLength={100}
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="Nome do grupo (ex.: Franquias Nordeste)"
              className="h-9 rounded-control border border-line bg-field px-3 text-[13.5px] text-fg"
            />
            <input
              type="text"
              maxLength={400}
              value={newDesc}
              onChange={(e) => setNewDesc(e.target.value)}
              placeholder="Descrição opcional"
              className="h-9 rounded-control border border-line bg-field px-3 text-[13.5px] text-fg"
            />
          </div>
          <div>
            <p className="mb-1.5 text-[12px] font-medium text-fg-2">Selecione as unidades / clientes do grupo:</p>
            <div className="flex flex-wrap gap-2">
              {data.units.map((u) => {
                const on = pickedProjects.includes(u.projectId);
                return (
                  <button
                    key={u.projectId}
                    type="button"
                    onClick={() => toggleProject(u.projectId)}
                    className={`rounded-chip border px-2.5 py-1 text-[12.5px] font-medium ${on ? "border-accent bg-accent-soft text-accent" : "border-line bg-surface text-fg-2 hover:text-fg"}`}
                  >
                    {u.projectName}
                  </button>
                );
              })}
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setShowCreate(false)} className={btn.small}>Cancelar</button>
            <button type="submit" disabled={pending || !newName.trim()} className={btn.primary}>Salvar grupo</button>
          </div>
        </form>
      )}

      {/* Filtro de grupos */}
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => setSelectedGroupId("all")}
          className={`rounded-chip border px-3 py-1.5 text-[13px] font-medium ${selectedGroupId === "all" ? "border-accent bg-accent-soft text-accent" : "border-line bg-card text-fg-2 hover:text-fg"}`}
        >
          Todas as unidades ({data.units.length})
        </button>
        {groups.map((g) => (
          <div key={g.id} className="inline-flex items-center gap-1">
            <button
              type="button"
              onClick={() => setSelectedGroupId(g.id)}
              className={`rounded-chip border px-3 py-1.5 text-[13px] font-medium ${selectedGroupId === g.id ? "border-accent bg-accent-soft text-accent" : "border-line bg-card text-fg-2 hover:text-fg"}`}
            >
              <Building2 size={13} className="mr-1 inline" aria-hidden /> {g.name} ({g.projectIds.length})
            </button>
            {canEdit && selectedGroupId === g.id && (
              <button
                type="button"
                title="Excluir grupo"
                onClick={() => handleDeleteGroup(g.id)}
                className="rounded-full p-1 text-fg-2 hover:text-error-fg"
              >
                <Trash2 size={13} />
              </button>
            )}
          </div>
        ))}
      </div>

      {/* KPIs consolidados */}
      <section aria-label="KPIs consolidados" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        {[
          { label: "Investimento total", value: brl(consolidated.totalSpend) },
          { label: "Conversões", value: Math.round(consolidated.totalConversions).toLocaleString("pt-BR") },
          { label: "Receita consolidada", value: brl(consolidated.totalRevenue) },
          { label: "ROAS médio", value: consolidated.roas != null ? `${consolidated.roas.toFixed(2).replace(".", ",")}x` : "—" },
          { label: "CPA médio", value: consolidated.cpa != null ? brl2(consolidated.cpa) : "—" },
        ].map((k) => (
          <div key={k.label} className="rounded-card border border-line bg-card p-4">
            <p className="text-[12px] text-fg-2">{k.label}</p>
            <p className="mt-1 text-[22px] font-bold text-fg tnum">{k.value}</p>
          </div>
        ))}
      </section>

      {/* Tabela de ranking lado a lado */}
      <section className="rounded-card border border-line bg-card p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="flex items-center gap-1.5 text-[15px] font-semibold text-fg">
            <Trophy size={15} className="text-accent" aria-hidden /> Ranking comparativo por unidade
          </h2>
          <label className="flex items-center gap-2 text-[12.5px] text-fg-2">
            Ordenar por:
            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as UnitRankSort)}
              className="h-8 rounded-control border border-line bg-field px-2 text-fg"
            >
              <option value="spend">Investimento</option>
              <option value="roas">ROAS</option>
              <option value="conversions">Conversões</option>
              <option value="revenue">Receita</option>
              <option value="cpa">Menor CPA</option>
              <option value="ctr">CTR</option>
            </select>
          </label>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-[13px] tnum">
            <thead>
              <tr className="border-b border-line text-[11.5px] text-fg-2">
                <th className="py-2 pr-3">#</th>
                <th className="py-2 pr-3">Unidade / Cliente</th>
                <th className="py-2 pr-3 text-right">Investimento</th>
                <th className="py-2 pr-3 text-right">Conversões</th>
                <th className="py-2 pr-3 text-right">CPA</th>
                <th className="py-2 pr-3 text-right">Receita</th>
                <th className="py-2 pr-3 text-right">ROAS</th>
                <th className="py-2 text-right">CTR</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line/60">
              {ranked.map((u, idx) => (
                <tr key={u.projectId} className="hover:bg-surface/60">
                  <td className="py-2.5 pr-3 font-semibold text-fg-2">{idx + 1}º</td>
                  <td className="py-2.5 pr-3 font-medium text-fg">
                    <Link href={`/painel/workspaces/${u.projectId}`} className="hover:text-accent hover:underline">
                      {u.projectName}
                    </Link>
                  </td>
                  <td className="py-2.5 pr-3 text-right">{brl(u.spend)}</td>
                  <td className="py-2.5 pr-3 text-right">{Math.round(u.conversions).toLocaleString("pt-BR")}</td>
                  <td className="py-2.5 pr-3 text-right">{u.cpa != null ? brl2(u.cpa) : "—"}</td>
                  <td className="py-2.5 pr-3 text-right">{brl(u.revenue)}</td>
                  <td className="py-2.5 pr-3 text-right font-semibold">{u.roas != null ? `${u.roas.toFixed(2).replace(".", ",")}x` : "—"}</td>
                  <td className="py-2.5 text-right">{u.ctr != null ? `${(u.ctr * 100).toFixed(2).replace(".", ",")}%` : "—"}</td>
                </tr>
              ))}
              {ranked.length === 0 && (
                <tr>
                  <td colSpan={8} className="py-6 text-center text-fg-2">Nenhuma unidade encontrada neste grupo.</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>
      {toast.node}
    </div>
  );
}
