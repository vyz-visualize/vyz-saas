// Início do parceiro: em uma tela, o que ele precisa decidir hoje. A porta do
// VYZ (perguntar), a carteira da semana, o que pede atenção (carrossel), o A
// Fazer, a situação de uso dos clientes e os dashboards mexidos por último.
// Tudo o que já foi lido aparece na hora e atualiza por trás.

import type { ApiClient, ApiClientStatus, ClientsResponse, DashboardsResponse, InsightsResponse, TasksResponse } from "@vyz/shared";
import { router, Stack } from "expo-router";
import { useEffect, useState } from "react";
import { Pressable, RefreshControl, ScrollView, Text, View } from "react-native";
import { useApi } from "@/lib/query";
import { noteSummaryOpened } from "@/lib/store-review";
import { useWorkspace } from "@/lib/workspace";
import { AskBar } from "@/ui/AskBar";
import { cardStyle, DashboardCard, statusColor, StatusChip } from "@/ui/cards";
import { IconBell, IconChart, IconCheck, IconChevron, IconChevronDown, IconUsers } from "@/ui/icons";
import { InsightTile } from "@/ui/insight";
import { Avatar, BrandMark, Button, Divider, EmptyState, IconButton, Notice, SectionHeader, SkeletonCard, tap, TextAction } from "@/ui/kit";
import { useLayout } from "@/ui/layout";
import { Enter, PressScale } from "@/ui/motion";
import { PortfolioCard } from "@/ui/PortfolioCard";
import { type as typo, useTheme } from "@/ui/theme";
import { greeting, plural } from "@/ui/time";
import { WorkspaceSheet } from "@/ui/WorkspaceSheet";

const STATUS_ORDER: ApiClientStatus[] = ["usando", "esfriando", "parado", "nunca_abriu", "sem_link"];
const STATUS_WORD: Record<ApiClientStatus, string> = { usando: "usando", esfriando: "esfriando", parado: "parados", nunca_abriu: "nunca abriram", sem_link: "sem acesso" };

function TodoCard({ open, late, fresh }: { open: number; late: number; fresh: number }) {
  const t = useTheme();
  const caption = open === 0 ? "Tudo em dia" : [late ? plural(late, "atrasada", "atrasadas") : null, fresh ? plural(fresh, "nova do VYZ", "novas do VYZ") : null].filter(Boolean).join(" · ") || "Por prioridade e prazo";
  return (
    <PressScale
      label={`A Fazer: ${plural(open, "tarefa aberta", "tarefas abertas")}`}
      onPress={() => {
        tap();
        router.push("/a-fazer");
      }}
      style={[cardStyle(t), { flexDirection: "row", alignItems: "center", gap: 14, paddingVertical: 14 }]}
    >
      <View style={{ width: 46, height: 46, borderRadius: 23, backgroundColor: late ? t.dangerSoft : t.accentSoft, alignItems: "center", justifyContent: "center" }}>
        <Text style={{ color: late ? t.danger : t.accent, fontSize: 18, fontWeight: "800", fontVariant: ["tabular-nums"] }}>{open}</Text>
      </View>
      <View style={{ flex: 1, gap: 1 }}>
        <Text style={{ color: t.fg, ...typo.heading, fontSize: 16.5 }}>A Fazer</Text>
        <Text style={{ color: late ? t.danger : t.fg2, fontSize: 13, lineHeight: 18 }} numberOfLines={1}>
          {caption}
        </Text>
      </View>
      <IconChevron color={t.fg3} size={18} />
    </PressScale>
  );
}

/** Como os clientes estão usando o que foi entregue: a barra por situação e quem esfriou. */
function ClientsHealth({ clients }: { clients: ApiClient[] }) {
  const t = useTheme();
  const groups = STATUS_ORDER.map((s) => ({ status: s, count: clients.filter((c) => c.status === s).length })).filter((g) => g.count > 0);
  const cold = clients.filter((c) => c.status === "parado" || c.status === "esfriando" || c.status === "nunca_abriu").slice(0, 3);
  return (
    <View style={[cardStyle(t), { gap: 14 }]}>
      <View style={{ flexDirection: "row", height: 10, borderRadius: 5, overflow: "hidden", gap: 2 }}>
        {groups.map((g) => (
          <View key={g.status} style={{ flex: g.count, backgroundColor: statusColor(t, g.status).fg, opacity: g.status === "nunca_abriu" || g.status === "sem_link" ? 0.45 : 1 }} />
        ))}
      </View>
      <View style={{ flexDirection: "row", flexWrap: "wrap", columnGap: 14, rowGap: 6 }}>
        {groups.map((g) => (
          <View key={g.status} style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
            <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: statusColor(t, g.status).fg, opacity: g.status === "nunca_abriu" || g.status === "sem_link" ? 0.45 : 1 }} />
            <Text style={{ color: t.fg2, fontSize: 13, lineHeight: 18 }}>
              <Text style={{ color: t.fg, fontWeight: "800", fontVariant: ["tabular-nums"] }}>{g.count}</Text> {STATUS_WORD[g.status]}
            </Text>
          </View>
        ))}
      </View>
      {cold.length > 0 ? (
        <View style={{ marginHorizontal: -16, marginBottom: -16 }}>
          {cold.map((c) => (
            <View key={c.id}>
              <Divider />
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`Abrir ${c.name}`}
                onPress={() => {
                  tap();
                  router.push({ pathname: "/clientes/[id]", params: { id: c.id } });
                }}
                style={({ pressed }) => ({ flexDirection: "row", alignItems: "center", gap: 12, minHeight: 56, paddingHorizontal: 16, paddingVertical: 9, backgroundColor: pressed ? t.surface2 : "transparent" })}
              >
                <BrandMark name={c.name} logoUrl={c.logoUrl} color={c.color} size={34} />
                <Text style={{ color: t.fg, fontSize: 15, lineHeight: 20, fontWeight: "600", flex: 1 }} numberOfLines={1}>
                  {c.name}
                </Text>
                <StatusChip status={c.status} align="center" />
                <IconChevron color={t.fg3} size={16} />
              </Pressable>
            </View>
          ))}
        </View>
      ) : null}
    </View>
  );
}

export function HomePartner() {
  const t = useTheme();
  const L = useLayout();
  const { me, workspace, shared, error: meError, refresh } = useWorkspace();
  const base = workspace ? `/workspaces/${workspace.id}` : null;
  const dash = useApi<DashboardsResponse>(base && `${base}/dashboards`);
  const ins = useApi<InsightsResponse>(base && `${base}/insights?periodo=7d`);
  const tasks = useApi<TasksResponse>(base && `${base}/tasks?abertas=1`);
  const clients = useApi<ClientsResponse>(base && `${base}/clients`);
  const [picker, setPicker] = useState(false);
  const [pulling, setPulling] = useState(false);

  // resumo da carteira aberto com sucesso: momento de valor para a avaliação na loja
  useEffect(() => {
    if (dash.data && !dash.error) noteSummaryOpened();
  }, [dash.data, dash.error]);

  const reload = async () => {
    setPulling(true);
    await Promise.all([refresh(), dash.reload(), ins.reload(), tasks.reload(), clients.reload()]);
    setPulling(false);
  };

  const first = me?.user.fullName.split(" ")[0];
  const many = (me?.workspaces.length ?? 0) > 1;
  const items = dash.data?.dashboards ?? [];
  const recent = [...items].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)).slice(0, 3);
  const insights = ins.data?.insights ?? [];
  const attention = insights.filter((i) => i.tone === "bad").slice(0, 6);
  const carousel = attention.length > 0 ? attention : insights.slice(0, 6);
  const pulseOf = (id: string) => ins.data?.pulse.find((p) => p.id === id);
  // a carteira soma todos os dashboards; se algum dia não couberem todos, o rodapé diz quantos entraram
  const coverage = ins.data?.coverage;
  const partial = coverage && coverage.dashboards < coverage.total ? coverage : null;
  const todo = tasks.data ? { open: tasks.data.tasks.length, late: tasks.data.tasks.filter((x) => x.situation === "atrasado").length, fresh: tasks.data.tasks.filter((x) => x.isNew).length } : null;
  const list = clients.data?.clients ?? [];
  const failed = dash.error ?? meError;
  const tile = Math.min(300, Math.round(L.contentWidth * 0.8));

  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <Stack.Screen options={{ headerShown: false }} />
      <WorkspaceSheet open={picker} onClose={() => setPicker(false)} />
      <ScrollView
        contentContainerStyle={[L.content, { paddingTop: L.top, paddingBottom: L.tabBarSpace, gap: 14 }]}
        refreshControl={<RefreshControl refreshing={pulling} onRefresh={reload} tintColor={t.accent} colors={[t.accent]} progressBackgroundColor={t.surface} />}
      >
        <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
          <Pressable
            disabled={!many}
            accessibilityRole="button"
            accessibilityLabel={many ? `Organização ${workspace?.name ?? ""}. Trocar de organização` : (workspace?.name ?? "VYZ")}
            onPress={() => {
              tap();
              setPicker(true);
            }}
            style={({ pressed }) => ({ flex: 1, flexDirection: "row", alignItems: "center", gap: 12, minHeight: 48, opacity: pressed ? 0.7 : 1 })}
          >
            <BrandMark name={workspace?.name ?? "VYZ"} logoUrl={workspace?.brand.logoUrl} color={workspace?.brand.color} size={46} />
            <View style={{ flex: 1 }}>
              <Text style={{ color: t.fg2, fontSize: 13.5, lineHeight: 18 }} numberOfLines={1}>
                {greeting()}
                {first ? `, ${first}` : ""}
              </Text>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
                <Text accessibilityRole="header" style={{ color: t.fg, fontSize: L.small ? 20 : 22, lineHeight: 28, fontWeight: "800", letterSpacing: -0.6, flexShrink: 1 }} numberOfLines={1}>
                  {workspace?.name ?? "VYZ"}
                </Text>
                {many ? <IconChevronDown color={t.fg2} size={18} /> : null}
              </View>
            </View>
          </Pressable>
          <IconButton label="Notificações" onPress={() => router.push("/notificacoes")}>
            <IconBell color={t.fg} size={20} />
          </IconButton>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Conta"
            hitSlop={6}
            onPress={() => {
              tap();
              router.push("/conta");
            }}
            style={({ pressed }) => ({ opacity: pressed ? 0.7 : 1 })}
          >
            <Avatar name={me?.user.fullName || me?.user.email || "V"} size={44} />
          </Pressable>
        </View>

        <Enter>
          <AskBar />
        </Enter>

        <Notice text={failed} onRetry={failed ? reload : undefined} />

        {me && !workspace ? (
          <EmptyState icon={<IconUsers color={t.accent} size={26} />} title="Sua conta ainda não tem uma organização" text="Crie a sua em vyzualize.com.br. Se alguém compartilhou um dashboard com você, peça para usar este mesmo e-mail." />
        ) : (
          <>
            <Enter index={1}>
              <PortfolioCard
                title="Sua carteira · últimos 7 dias"
                pulse={ins.data?.pulse}
                loading={ins.loading || dash.loading}
                footer={
                  !dash.data
                    ? undefined
                    : partial
                      ? // a soma não cobre tudo: diz quantos entraram
                        `Soma dos ${partial.dashboards} dashboards mais recentes, de ${partial.total}`
                      : `${plural(items.length, "dashboard", "dashboards")}${list.length ? ` · ${plural(list.length, "cliente", "clientes")}` : ""}`
                }
              />
            </Enter>

            {carousel.length > 0 ? (
              <Enter index={2} style={{ gap: 10 }}>
                <SectionHeader
                  title={attention.length > 0 ? "Pede atenção" : "Destaques da semana"}
                  caption={attention.length > 0 ? `${plural(attention.length, "ponto", "pontos")} nos últimos 7 dias` : "O que o VYZ encontrou nos últimos 7 dias"}
                  right={<TextAction label="Ver todos" onPress={() => router.navigate("/destaques")} />}
                />
                <ScrollView horizontal showsHorizontalScrollIndicator={false} decelerationRate="fast" snapToInterval={tile + 10} style={{ marginHorizontal: -L.gutter }} contentContainerStyle={{ paddingHorizontal: L.gutter, gap: 10 }}>
                  {carousel.map((i) => (
                    <InsightTile key={`${i.dashboardId}:${i.id}`} insight={i} width={tile} />
                  ))}
                </ScrollView>
              </Enter>
            ) : ins.data && items.length > 0 ? (
              <Enter index={2}>
                <View style={[cardStyle(t), { flexDirection: "row", alignItems: "center", gap: 12 }]}>
                  <View style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: t.goodSoft, alignItems: "center", justifyContent: "center" }}>
                    <IconCheck color={t.good} size={20} strokeWidth={2.2} />
                  </View>
                  <View style={{ flex: 1, gap: 1 }}>
                    <Text style={{ color: t.fg, ...typo.heading }}>Nada fora do normal</Text>
                    <Text style={{ color: t.fg2, fontSize: 13, lineHeight: 18 }}>O VYZ avisa aqui quando algo mudar nas contas.</Text>
                  </View>
                </View>
              </Enter>
            ) : ins.loading && items.length > 0 ? (
              <SkeletonCard lines={2} height={120} />
            ) : null}

            {todo ? (
              <Enter index={3}>
                <TodoCard {...todo} />
              </Enter>
            ) : null}

            {list.length > 0 ? (
              <Enter index={4} style={{ gap: 10 }}>
                <SectionHeader title="Seus clientes" caption="Quem está abrindo o que você entrega" right={<TextAction label="Ver todos" onPress={() => router.navigate("/clientes")} />} />
                <ClientsHealth clients={list} />
              </Enter>
            ) : null}

            {dash.loading ? (
              <View style={{ gap: 12 }}>
                <SkeletonCard lines={2} height={132} aside />
                <SkeletonCard lines={2} height={132} aside />
              </View>
            ) : items.length > 0 ? (
              <View style={{ gap: 10 }}>
                <SectionHeader title="Dashboards recentes" right={<TextAction label={`Ver os ${items.length}`} onPress={() => router.navigate("/dashboards")} />} />
                {recent.map((d, i) => (
                  <DashboardCard key={d.id} item={d} pulse={pulseOf(d.id)} index={i} onShare={dash.data?.canCreate ? () => router.push({ pathname: "/compartilhar", params: { id: d.id, nome: d.name } }) : undefined} />
                ))}
              </View>
            ) : dash.data ? (
              <EmptyState
                icon={<IconChart color={t.accent} size={26} />}
                title="Crie o seu primeiro dashboard"
                text={dash.data.canCreate ? "Escolha o objetivo, o visual e as contas. Em um minuto ele está pronto para compartilhar com o cliente." : "Quando alguém da equipe criar um dashboard, ele aparece aqui."}
                action={dash.data.canCreate ? <Button size="md" inline label="Criar dashboard" onPress={() => router.push("/dashboards/novo")} /> : undefined}
              />
            ) : null}

            {shared.length > 0 ? (
              <View style={{ gap: 10 }}>
                <SectionHeader title="Compartilhados com você" caption="Dashboards que outro parceiro liberou para este login" />
                {shared.map((s, i) => (
                  <Enter key={s.accessId} index={i}>
                    <PressScale
                      label={`Abrir ${s.name}`}
                      onPress={() => {
                        tap();
                        router.push({ pathname: "/dashboards/[id]", params: { id: s.dashboardId } });
                      }}
                      style={[cardStyle(t), { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 14 }]}
                    >
                      <BrandMark name={s.sharedBy} logoUrl={s.brand.logoUrl} color={s.brand.color} size={42} />
                      <View style={{ flex: 1, gap: 1 }}>
                        <Text style={{ color: t.fg, ...typo.heading }} numberOfLines={1}>
                          {s.name}
                        </Text>
                        <Text style={{ color: t.fg2, fontSize: 13, lineHeight: 18 }} numberOfLines={1}>
                          {s.sharedBy}
                        </Text>
                      </View>
                      <IconChevron color={t.fg3} size={18} />
                    </PressScale>
                  </Enter>
                ))}
              </View>
            ) : null}
          </>
        )}
      </ScrollView>
    </View>
  );
}
