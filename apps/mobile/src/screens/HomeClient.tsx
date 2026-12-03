// Início do cliente de um parceiro: a marca de quem compartilhou, o resultado
// da semana somado e os dashboards que ele recebeu, com os destaques do VYZ
// sobre eles. Sem carteira, sem equipe, sem plano: só o que é dele.

import type { InsightsResponse } from "@vyz/shared";
import { router, Stack } from "expo-router";
import { useState } from "react";
import { Pressable, RefreshControl, ScrollView, Text, View } from "react-native";
import { useApi } from "@/lib/query";
import { useWorkspace } from "@/lib/workspace";
import { cardStyle, Metric, PLATFORM_LABEL, pulseMetrics } from "@/ui/cards";
import { IconChart, IconChevron, IconPulse } from "@/ui/icons";
import { InsightCard } from "@/ui/insight";
import { Avatar, BrandMark, EmptyState, Notice, SectionHeader, SkeletonCard, tap, TextAction } from "@/ui/kit";
import { useLayout } from "@/ui/layout";
import { Enter, PressScale } from "@/ui/motion";
import { PortfolioCard } from "@/ui/PortfolioCard";
import { radius, type as typo, useTheme } from "@/ui/theme";
import { greeting, plural } from "@/ui/time";
import { Wordmark } from "@/ui/Wordmark";

export function HomeClient() {
  const t = useTheme();
  const L = useLayout();
  const { me, shared, refresh } = useWorkspace();
  const ins = useApi<InsightsResponse>("/shared/insights?periodo=7d");
  const [pulling, setPulling] = useState(false);
  const partner = shared[0];
  // mais de um parceiro compartilhou: a tela não assume a marca de um só
  const single = shared.every((s) => s.sharedBy === partner?.sharedBy);
  const first = me?.user.fullName.split(" ")[0];
  const highlights = (ins.data?.insights ?? []).slice(0, 3);
  const pulseOf = (id: string) => ins.data?.pulse.find((p) => p.id === id);

  const reload = async () => {
    setPulling(true);
    await Promise.all([refresh(), ins.reload()]);
    setPulling(false);
  };

  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <Stack.Screen options={{ headerShown: false }} />
      <ScrollView
        contentContainerStyle={[L.content, { paddingTop: L.top, paddingBottom: L.tabBarSpace, gap: 14 }]}
        refreshControl={<RefreshControl refreshing={pulling} onRefresh={reload} tintColor={t.accent} colors={[t.accent]} progressBackgroundColor={t.surface} />}
      >
        <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
          {partner && single ? <BrandMark name={partner.sharedBy} logoUrl={partner.brand.logoUrl} color={partner.brand.color} size={46} /> : null}
          <View style={{ flex: 1 }}>
            <Text style={{ color: t.fg2, fontSize: 13.5, lineHeight: 18 }} numberOfLines={1}>
              {greeting()}
              {first ? `, ${first}` : ""}
            </Text>
            <Text accessibilityRole="header" style={{ color: t.fg, fontSize: L.small ? 20 : 22, lineHeight: 28, fontWeight: "800", letterSpacing: -0.6 }} numberOfLines={1}>
              {partner && single ? partner.sharedBy : "Seus dashboards"}
            </Text>
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Conta"
            hitSlop={6}
            onPress={() => {
              tap();
              router.navigate("/perfil");
            }}
            style={({ pressed }) => ({ opacity: pressed ? 0.7 : 1 })}
          >
            <Avatar name={me?.user.fullName || me?.user.email || "V"} size={44} />
          </Pressable>
        </View>

        <Notice text={ins.error} onRetry={ins.error ? reload : undefined} />

        <Enter>
          <PortfolioCard
            title="Seu resultado · últimos 7 dias"
            pulse={ins.data?.pulse}
            loading={ins.loading}
            brandColor={single ? partner?.brand.color : null}
            footer={plural(shared.length, "dashboard compartilhado com você", "dashboards compartilhados com você")}
          />
        </Enter>

        <SectionHeader title={shared.length === 1 ? "Seu dashboard" : "Seus dashboards"} caption="Toque para ver os números por dentro" />
        {shared.map((s, i) => {
          const p = pulseOf(s.dashboardId);
          return (
            <Enter key={s.accessId} index={i + 1}>
              <PressScale
                label={`Abrir ${s.name}`}
                onPress={() => {
                  tap();
                  router.push({ pathname: "/dashboards/[id]", params: { id: s.dashboardId } });
                }}
                style={[cardStyle(t), { gap: 14 }]}
              >
                <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
                  <View style={{ width: 42, height: 42, borderRadius: radius.md, backgroundColor: t.accentSoft, alignItems: "center", justifyContent: "center" }}>
                    <IconChart color={t.accent} size={20} />
                  </View>
                  <View style={{ flex: 1, gap: 1 }}>
                    <Text style={{ color: t.fg, ...typo.heading, fontSize: 16.5 }} numberOfLines={1}>
                      {s.name}
                    </Text>
                    <Text style={{ color: t.fg2, fontSize: 13, lineHeight: 18 }} numberOfLines={1}>
                      {[single ? null : s.sharedBy, s.clientName, p ? PLATFORM_LABEL[p.platform] : null].filter(Boolean).join(" · ") || "Toque para abrir"}
                    </Text>
                  </View>
                  <IconChevron color={t.fg3} size={18} />
                </View>
                {p ? (
                  <View style={{ flexDirection: "row", gap: 10 }}>
                    {pulseMetrics(p).map((m) => (
                      <Metric key={m.label} label={m.label} value={m.value} />
                    ))}
                  </View>
                ) : null}
              </PressScale>
            </Enter>
          );
        })}

        {ins.loading ? (
          <SkeletonCard lines={2} />
        ) : highlights.length > 0 ? (
          <View style={{ gap: 10 }}>
            <SectionHeader title="Destaques da semana" caption="O que mudou, o que vai bem e o que pede atenção" right={<TextAction label="Ver todos" onPress={() => router.navigate("/destaques")} />} />
            {highlights.map((i, n) => (
              <Enter key={`${i.dashboardId}:${i.id}`} index={n + 2}>
                <InsightCard insight={i} showDashboard={shared.length > 1} />
              </Enter>
            ))}
          </View>
        ) : ins.data ? (
          <EmptyState icon={<IconPulse color={t.accent} size={26} />} title="Nada fora do normal por enquanto" text="Quando algo mudar nos seus números, o destaque aparece aqui." />
        ) : null}

        {shared.some((s) => !s.brand.hideVyz) ? (
          <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 7, marginTop: 6, opacity: 0.7 }}>
            <Text style={{ color: t.fg3, fontSize: 12, lineHeight: 16 }}>Feito com</Text>
            <Wordmark width={34} color={t.fg3} />
          </View>
        ) : null}
      </ScrollView>
    </View>
  );
}
