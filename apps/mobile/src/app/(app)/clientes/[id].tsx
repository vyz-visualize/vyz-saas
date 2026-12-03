// Um cliente por dentro: a situação de uso, os dashboards dele (com o atalho
// de compartilhar), as pessoas com acesso (pelo link e pelo app) e a linha do
// tempo das visitas, da mais recente para trás.

import type { ClientDetailResponse, InsightsResponse } from "@vyz/shared";
import { router, Stack, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { RefreshControl, ScrollView, Text, View } from "react-native";
import { invalidateApi, useApi } from "@/lib/query";
import { useWorkspace } from "@/lib/workspace";
import { DashboardCard, Metric, StatusChip } from "@/ui/cards";
import { IconClock, IconUsers } from "@/ui/icons";
import { BrandMark, Card, Divider, EmptyState, ListRow, NavHeader, Notice, SectionHeader, SkeletonCard } from "@/ui/kit";
import { useLayout } from "@/ui/layout";
import { Enter } from "@/ui/motion";
import { PeopleList } from "@/ui/people";
import { type as typo, useTheme } from "@/ui/theme";
import { ago, duration, plural } from "@/ui/time";

const DEVICE = { desktop: "computador", mobile: "celular", tablet: "tablet" } as const;

export default function Cliente() {
  const t = useTheme();
  const L = useLayout();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { workspace } = useWorkspace();
  const base = workspace ? `/workspaces/${workspace.id}` : null;
  const { data, error, loading, reload } = useApi<ClientDetailResponse>(base && id ? `${base}/clients/${id}` : null);
  const ins = useApi<InsightsResponse>(base && `${base}/insights?periodo=7d`);
  const [pulling, setPulling] = useState(false);
  const c = data?.client;
  const people = (data?.people ?? []).filter((p) => p.state !== "revoked");

  const pull = async () => {
    setPulling(true);
    await reload();
    setPulling(false);
  };
  const changed = () => {
    if (base) invalidateApi(base);
  };

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: t.bg }}
      contentContainerStyle={[L.content, { paddingTop: L.top, paddingBottom: L.bottom, gap: 14 }]}
      refreshControl={<RefreshControl refreshing={pulling} onRefresh={pull} tintColor={t.accent} colors={[t.accent]} progressBackgroundColor={t.surface} />}
    >
      <Stack.Screen options={{ headerShown: false }} />
      <NavHeader title={c?.name ?? " "} caption="Cliente" onBack={() => (router.canGoBack() ? router.back() : router.replace("/clientes"))} />
      <Notice text={error} onRetry={error ? reload : undefined} />

      {loading ? (
        <View style={{ gap: 12 }}>
          <SkeletonCard lines={2} height={130} aside />
          <SkeletonCard lines={2} height={130} />
        </View>
      ) : null}

      {c && data ? (
        <>
          <Enter>
            <Card style={{ gap: 16 }}>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 14 }}>
                <BrandMark name={c.name} logoUrl={c.logoUrl} color={c.color} size={56} />
                <View style={{ flex: 1, gap: 5 }}>
                  <Text style={{ color: t.fg, ...typo.title, fontSize: 21, lineHeight: 26 }} numberOfLines={2}>
                    {c.name}
                  </Text>
                  <StatusChip status={c.status} />
                </View>
              </View>
              <View style={{ flexDirection: "row", gap: 10 }}>
                <Metric label="Última visita" value={ago(c.lastVisitAt) ?? "Nunca"} />
                <Metric label="Visitas · 30 dias" value={String(c.visits30)} />
                <Metric label="Pessoas" value={String(c.people)} />
              </View>
            </Card>
          </Enter>

          <SectionHeader title="Dashboards" caption={data.dashboards.length > 0 ? "Toque em compartilhar para liberar o acesso de alguém" : undefined} />
          {data.dashboards.length === 0 ? (
            <Notice tone="info" text="Este cliente ainda não tem dashboard. Crie um na aba Dashboards e escolha este cliente." />
          ) : (
            data.dashboards.map((d, i) => (
              <DashboardCard
                key={d.id}
                item={d}
                index={i + 1}
                showClient={false}
                pulse={ins.data?.pulse.find((p) => p.id === d.id)}
                onShare={data.canShare ? () => router.push({ pathname: "/compartilhar", params: { id: d.id, nome: d.name } }) : undefined}
              />
            ))
          )}

          <SectionHeader title="Pessoas com acesso" caption={people.length > 0 ? `${plural(people.filter((p) => p.app).length, "entra pelo app", "entram pelo app")} · ${plural(people.length, "pessoa no total", "pessoas no total")}` : undefined} />
          {people.length === 0 ? (
            <EmptyState icon={<IconUsers color={t.accent} size={24} />} title="Ninguém tem acesso ainda" text="Compartilhe um dashboard deste cliente: você gera o link e, com o e-mail da pessoa, o login dela no app." />
          ) : (
            <PeopleList people={people} showDashboard={data.dashboards.length > 1} onChanged={changed} />
          )}

          {data.timeline.length > 0 ? (
            <>
              <SectionHeader title="Visitas" caption="Quem abriu, quando e por quanto tempo" />
              <Card padded={false} style={{ gap: 0, overflow: "hidden" }}>
                {data.timeline.slice(0, 20).map((v, i) => (
                  <View key={v.id}>
                    {i > 0 ? <Divider inset={62} /> : null}
                    <ListRow
                      label={v.who}
                      caption={[v.dashboardName, duration(v.seconds), v.device ? DEVICE[v.device] : null].filter(Boolean).join(" · ")}
                      icon={<IconClock color={t.fg2} size={18} />}
                      right={<Text style={{ color: t.fg3, fontSize: 12.5 }}>{ago(v.at)}</Text>}
                    />
                  </View>
                ))}
              </Card>
            </>
          ) : null}
        </>
      ) : null}
    </ScrollView>
  );
}
