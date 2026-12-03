// Destaques: a central do que o VYZ encontrou. No topo, quantos pontos pedem
// atenção, quantos vão bem e quantas oportunidades (tocar filtra). A lista sai
// por prioridade (atenção primeiro) ou por cliente, no período escolhido, e
// fecha com o pulso de cada conta. O parceiro vê a organização inteira; o
// cliente, só os dashboards que recebeu.

import type { ApiInsight, InsightsResponse } from "@vyz/shared";
import { router } from "expo-router";
import { useState } from "react";
import { Pressable, RefreshControl, ScrollView, Text, View } from "react-native";
import { useApi } from "@/lib/query";
import { useWorkspace } from "@/lib/workspace";
import { cardStyle, Metric, PLATFORM_LABEL, pulseMetrics } from "@/ui/cards";
import { IconPulse } from "@/ui/icons";
import { InsightCard, toneColor, ToneIcon } from "@/ui/insight";
import { Chip, EmptyState, Notice, ScreenHeader, SectionHeader, Segmented, SkeletonCard, tap } from "@/ui/kit";
import { useLayout } from "@/ui/layout";
import { Enter, PressScale } from "@/ui/motion";
import { radius, type as typo, useTheme } from "@/ui/theme";
import { plural } from "@/ui/time";

type Period = InsightsResponse["period"];
type Tone = ApiInsight["tone"];
type Group = "prioridade" | "cliente";

const PERIODS: { value: Period; label: string }[] = [
  { value: "7d", label: "7 dias" },
  { value: "30d", label: "30 dias" },
  { value: "mes", label: "Este mês" },
];
const GROUPS: { value: Group; label: string }[] = [
  { value: "prioridade", label: "Por prioridade" },
  { value: "cliente", label: "Por cliente" },
];
const TONES: { tone: Tone; label: string; section: string }[] = [
  { tone: "bad", label: "Atenção", section: "Pede atenção" },
  { tone: "good", label: "Indo bem", section: "Indo bem" },
  { tone: "info", label: "Ideias", section: "Oportunidades" },
];

export default function Destaques() {
  const t = useTheme();
  const L = useLayout();
  const { workspace, mode } = useWorkspace();
  const client = mode === "client";
  const [period, setPeriod] = useState<Period>("7d");
  const [tone, setTone] = useState<Tone | null>(null);
  const [group, setGroup] = useState<Group>("prioridade");
  const path = client ? `/shared/insights?periodo=${period}` : workspace ? `/workspaces/${workspace.id}/insights?periodo=${period}` : null;
  const { data, error, loading, refreshing, reload } = useApi<InsightsResponse>(path);
  const [pulling, setPulling] = useState(false);

  const all = data?.insights ?? [];
  const count = (k: Tone) => all.filter((i) => i.tone === k).length;
  const shown = all.filter((i) => !tone || i.tone === tone);
  // seções: por tom (atenção primeiro) ou por cliente (os com mais atenção primeiro)
  const sections: { key: string; title: string; caption?: string; items: ApiInsight[] }[] =
    group === "cliente" && !client
      ? [...new Set(shown.map((i) => i.projectName || "Sem cliente"))]
          .map((name) => ({ key: name, title: name, items: shown.filter((i) => (i.projectName || "Sem cliente") === name) }))
          .map((s) => ({ ...s, caption: plural(s.items.length, "destaque", "destaques") }))
          .sort((a, b) => b.items.filter((i) => i.tone === "bad").length - a.items.filter((i) => i.tone === "bad").length || b.items.length - a.items.length)
      : TONES.map((x) => ({ key: x.tone, title: x.section, items: shown.filter((i) => i.tone === x.tone) })).filter((s) => s.items.length > 0);
  const periodLabel = PERIODS.find((p) => p.value === period)?.label.toLowerCase();

  const pull = async () => {
    setPulling(true);
    await reload();
    setPulling(false);
  };

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: t.bg }}
      contentContainerStyle={[L.content, { paddingTop: L.top, paddingBottom: L.tabBarSpace, gap: 12 }]}
      refreshControl={<RefreshControl refreshing={pulling} onRefresh={pull} tintColor={t.accent} colors={[t.accent]} progressBackgroundColor={t.surface} />}
    >
      <ScreenHeader title="Destaques" caption={client ? "O que mudou, o que vai bem e o que pede atenção nos seus números." : "O VYZ lê as contas e aponta o que mudou, o que vai bem e o que pede atenção."} />
      <Segmented options={PERIODS} value={period} onChange={setPeriod} />
      <Notice text={error} onRetry={error ? reload : undefined} />

      {data && all.length > 0 ? (
        <View style={{ flexDirection: "row", gap: 8 }}>
          {TONES.map((x) => {
            const c = toneColor(t, x.tone);
            const Icon = ToneIcon[x.tone];
            const on = tone === x.tone;
            return (
              <Pressable
                key={x.tone}
                accessibilityRole="button"
                accessibilityState={{ selected: on }}
                accessibilityLabel={`${x.label}: ${count(x.tone)}. ${on ? "Tirar o filtro" : "Filtrar"}`}
                onPress={() => {
                  tap();
                  setTone(on ? null : x.tone);
                }}
                style={({ pressed }) => ({ flex: 1, minHeight: 78, borderRadius: radius.lg, padding: 12, backgroundColor: c.bg, borderWidth: 1.5, borderColor: on ? c.fg : "transparent", gap: 2, opacity: pressed ? 0.8 : tone && !on ? 0.55 : 1 })}
              >
                <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
                  <Text style={{ color: c.fg, fontSize: 26, lineHeight: 31, fontWeight: "800", fontVariant: ["tabular-nums"] }}>{count(x.tone)}</Text>
                  <Icon color={c.fg} size={18} strokeWidth={2.2} />
                </View>
                <Text style={{ color: c.fg, fontSize: 12.5, fontWeight: "700" }} numberOfLines={1}>
                  {x.label}
                </Text>
              </Pressable>
            );
          })}
        </View>
      ) : null}

      {!client && all.length > 0 ? <Segmented options={GROUPS} value={group} onChange={setGroup} /> : null}

      {loading ? (
        <View style={{ gap: 10 }}>
          <SkeletonCard lines={2} />
          <SkeletonCard lines={2} />
          <SkeletonCard lines={2} />
        </View>
      ) : null}

      {data && all.length === 0 ? <EmptyState icon={<IconPulse color={t.accent} size={26} />} title="Nada fora do normal por enquanto" text="Assim que as contas tiverem movimento suficiente, os destaques aparecem aqui." /> : null}

      <View style={{ gap: 12, opacity: refreshing ? 0.6 : 1 }}>
        {sections.map((s) => (
          <View key={`${group}:${s.key}`} style={{ gap: 10 }}>
            <SectionHeader title={s.title} caption={s.caption} right={<Chip label={String(s.items.length)} tone={s.key === "bad" ? "bad" : s.key === "good" ? "good" : "accent"} />} />
            {s.items.map((i, n) => (
              <Enter key={`${i.dashboardId}:${i.id}`} index={n}>
                <InsightCard insight={i} />
              </Enter>
            ))}
          </View>
        ))}
      </View>

      {data && data.pulse.length > 0 ? (
        <>
          <SectionHeader title="Pulso das contas" caption={`Investimento e retorno · ${periodLabel}`} />
          {data.pulse.map((p) => (
            <PressScale
              key={p.id}
              label={`Abrir ${p.name}`}
              onPress={() => {
                tap();
                router.push({ pathname: "/dashboards/[id]", params: { id: p.id } });
              }}
              style={[cardStyle(t), { gap: 12 }]}
            >
              <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
                <View style={{ flex: 1 }}>
                  <Text style={{ color: t.fg, ...typo.heading }} numberOfLines={1}>
                    {p.name}
                  </Text>
                  {p.projectName ? (
                    <Text style={{ color: t.fg2, fontSize: 12.5, lineHeight: 17 }} numberOfLines={1}>
                      {p.projectName}
                    </Text>
                  ) : null}
                </View>
                <Chip label={PLATFORM_LABEL[p.platform]} tone="accent" />
              </View>
              <View style={{ flexDirection: "row", gap: 10 }}>
                {pulseMetrics(p).map((m) => (
                  <Metric key={m.label} label={m.label} value={m.value} />
                ))}
              </View>
            </PressScale>
          ))}
        </>
      ) : null}
    </ScrollView>
  );
}
