// Destaque do VYZ: tom (bom, atenção, oportunidade), frase e de onde veio.
// Tocar abre o dashboard com a campanha ou o KPI em foco. Duas formas: o
// cartão das listas e o cartão estreito do carrossel do Início.

import type { ApiInsight } from "@vyz/shared";
import { router } from "expo-router";
import { StyleSheet, Text, View } from "react-native";
import { IconAlert, IconCheck, IconChevron, IconSpark } from "./icons";
import { tap } from "./kit";
import { PressScale } from "./motion";
import { elevation, radius, useTheme, type Theme } from "./theme";

export const TONE_LABEL = { good: "Indo bem", bad: "Atenção", info: "Oportunidade" } as const;

export function toneColor(t: Theme, tone: ApiInsight["tone"]): { fg: string; bg: string } {
  if (tone === "good") return { fg: t.good, bg: t.goodSoft };
  if (tone === "bad") return { fg: t.danger, bg: t.dangerSoft };
  return { fg: t.accent, bg: t.accentSoft };
}

export const ToneIcon = { good: IconCheck, bad: IconAlert, info: IconSpark } as const;

export function openInsight(insight: ApiInsight) {
  router.push({ pathname: "/dashboards/[id]", params: { id: insight.dashboardId, ...(insight.campaignId ? { campanha: insight.campaignId } : {}), ...(insight.metric ? { metrica: insight.metric } : {}) } });
}

/** De onde o destaque veio: "Cliente · Dashboard". */
const origin = (i: ApiInsight) => [i.projectName, i.dashboardName].filter(Boolean).join(" · ");

export function InsightCard({ insight, showDashboard = true, onPress }: { insight: ApiInsight; showDashboard?: boolean; onPress?: () => void }) {
  const t = useTheme();
  const c = toneColor(t, insight.tone);
  const Icon = ToneIcon[insight.tone];
  return (
    <PressScale
      label={`${TONE_LABEL[insight.tone]}: ${insight.title}`}
      scale={0.985}
      onPress={() => {
        tap();
        if (onPress) return onPress();
        openInsight(insight);
      }}
      style={{ flexDirection: "row", gap: 12, borderRadius: radius.lg, borderWidth: StyleSheet.hairlineWidth * 2, borderColor: t.line, backgroundColor: t.surface, padding: 14, ...elevation(t, 1) }}
    >
      <View style={{ width: 36, height: 36, borderRadius: 18, backgroundColor: c.bg, alignItems: "center", justifyContent: "center" }}>
        <Icon color={c.fg} size={18} strokeWidth={2.2} />
      </View>
      <View style={{ flex: 1, gap: 4 }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
          <Text style={{ color: c.fg, fontSize: 11.5, fontWeight: "700", textTransform: "uppercase", letterSpacing: 0.5 }}>{TONE_LABEL[insight.tone]}</Text>
          {showDashboard && (
            <Text style={{ color: t.fg3, fontSize: 12, flex: 1 }} numberOfLines={1}>
              {origin(insight)}
            </Text>
          )}
        </View>
        <Text style={{ color: t.fg, fontSize: 15.5, lineHeight: 21, fontWeight: "700", letterSpacing: -0.2 }}>{insight.title}</Text>
        <Text style={{ color: t.fg2, fontSize: 13.5, lineHeight: 19 }}>{insight.body}</Text>
      </View>
      <View style={{ justifyContent: "center" }}>
        <IconChevron color={t.fg3} size={16} />
      </View>
    </PressScale>
  );
}

/** Cartão do carrossel: largura fixa, a faixa do tom em cima e o texto cortado em três linhas. */
export function InsightTile({ insight, width }: { insight: ApiInsight; width: number }) {
  const t = useTheme();
  const c = toneColor(t, insight.tone);
  const Icon = ToneIcon[insight.tone];
  return (
    <PressScale
      label={`${TONE_LABEL[insight.tone]}: ${insight.title}`}
      onPress={() => {
        tap();
        openInsight(insight);
      }}
      style={{ width, minHeight: 168, borderRadius: radius.lg, borderWidth: StyleSheet.hairlineWidth * 2, borderColor: t.line, backgroundColor: t.surface, padding: 14, gap: 8, ...elevation(t, 1) }}
    >
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
        <View style={{ width: 30, height: 30, borderRadius: 15, backgroundColor: c.bg, alignItems: "center", justifyContent: "center" }}>
          <Icon color={c.fg} size={15} strokeWidth={2.3} />
        </View>
        <Text style={{ color: c.fg, fontSize: 11.5, fontWeight: "700", textTransform: "uppercase", letterSpacing: 0.5, flex: 1 }} numberOfLines={1}>
          {TONE_LABEL[insight.tone]}
        </Text>
        <IconChevron color={t.fg3} size={15} />
      </View>
      <Text style={{ color: t.fg, fontSize: 15.5, lineHeight: 21, fontWeight: "700", letterSpacing: -0.2 }} numberOfLines={2}>
        {insight.title}
      </Text>
      <Text style={{ color: t.fg2, fontSize: 13, lineHeight: 18, flex: 1 }} numberOfLines={3}>
        {insight.body}
      </Text>
      <Text style={{ color: t.fg3, fontSize: 12, lineHeight: 16 }} numberOfLines={1}>
        {origin(insight)}
      </Text>
    </PressScale>
  );
}
