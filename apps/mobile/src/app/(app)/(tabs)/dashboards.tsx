// Dashboards: a área de gerenciar o que foi criado. Busca, filtro por cliente,
// os números da semana em cada cartão, quem tem acesso e quando abriu, o
// atalho de compartilhar com o cliente e o botão de criar.

import type { DashboardsResponse, InsightsResponse } from "@vyz/shared";
import { router } from "expo-router";
import { useState } from "react";
import { FlatList, RefreshControl, ScrollView, View } from "react-native";
import { useApi } from "@/lib/query";
import { useWorkspace } from "@/lib/workspace";
import { DashboardCard } from "@/ui/cards";
import { IconChart, IconPlus, IconSearch } from "@/ui/icons";
import { Button, EmptyState, IconButton, Notice, PillButton, ScreenHeader, SearchField, SkeletonCard } from "@/ui/kit";
import { useLayout } from "@/ui/layout";
import { useTheme } from "@/ui/theme";
import { plural } from "@/ui/time";

const fold = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

export default function Dashboards() {
  const t = useTheme();
  const L = useLayout();
  const { workspace } = useWorkspace();
  const base = workspace ? `/workspaces/${workspace.id}` : null;
  const dash = useApi<DashboardsResponse>(base && `${base}/dashboards`);
  const ins = useApi<InsightsResponse>(base && `${base}/insights?periodo=7d`);
  const [query, setQuery] = useState("");
  const [client, setClient] = useState<string | null>(null);
  const [pulling, setPulling] = useState(false);

  const all = dash.data?.dashboards ?? [];
  const canCreate = !!dash.data?.canCreate;
  // os clientes que têm dashboard, na ordem do nome
  const clients = [...new Map(all.filter((d) => d.projectId).map((d) => [d.projectId!, d.projectName ?? d.clientName])).entries()].sort((a, b) => a[1].localeCompare(b[1], "pt-BR"));
  const q = fold(query.trim());
  const list = all.filter((d) => (!client || d.projectId === client) && (!q || fold(`${d.name} ${d.projectName ?? ""} ${d.clientName}`).includes(q)));
  const cols = L.wide ? 2 : 1;

  const reload = async () => {
    setPulling(true);
    await Promise.all([dash.reload(), ins.reload()]);
    setPulling(false);
  };
  const create = () => router.push("/dashboards/novo");

  return (
    <FlatList
      key={cols}
      numColumns={cols}
      columnWrapperStyle={cols > 1 ? { gap: 12 } : undefined}
      style={{ flex: 1, backgroundColor: t.bg }}
      contentContainerStyle={[L.content, { paddingTop: L.top, paddingBottom: L.tabBarSpace, gap: 12 }]}
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="on-drag"
      data={list}
      keyExtractor={(d) => d.id}
      refreshControl={<RefreshControl refreshing={pulling} onRefresh={reload} tintColor={t.accent} colors={[t.accent]} progressBackgroundColor={t.surface} />}
      ListHeaderComponent={
        <View style={{ gap: 12, marginBottom: 2 }}>
          <ScreenHeader
            title="Dashboards"
            caption={dash.data ? `${plural(all.length, "dashboard", "dashboards")} nesta organização` : "Crie, acompanhe e compartilhe"}
            right={
              canCreate ? (
                <IconButton label="Criar dashboard" tone="accent" onPress={create}>
                  <IconPlus color={t.accentFg} size={22} />
                </IconButton>
              ) : undefined
            }
          />
          <Notice text={dash.error} onRetry={dash.error ? reload : undefined} />
          {all.length > 3 ? <SearchField value={query} onChangeText={setQuery} placeholder="Buscar dashboard ou cliente" /> : null}
          {clients.length > 1 ? (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" style={{ marginHorizontal: -L.gutter }} contentContainerStyle={{ paddingHorizontal: L.gutter, gap: 8 }}>
              <PillButton label="Todos" selected={client === null} onPress={() => setClient(null)} />
              {clients.map(([id, name]) => (
                <PillButton key={id} label={name} selected={client === id} onPress={() => setClient(client === id ? null : id)} />
              ))}
            </ScrollView>
          ) : null}
        </View>
      }
      ListEmptyComponent={
        dash.error ? undefined : dash.loading || !base ? (
          <View style={{ gap: 12 }}>
            <SkeletonCard lines={2} height={150} />
            <SkeletonCard lines={2} height={150} />
            <SkeletonCard lines={2} height={150} />
          </View>
        ) : all.length === 0 ? (
          <EmptyState
            icon={<IconChart color={t.accent} size={26} />}
            title="Nenhum dashboard ainda"
            text={canCreate ? "Escolha o objetivo, o visual e as contas. Em um minuto ele está pronto para compartilhar com o cliente." : "Quando alguém da equipe criar um dashboard, ele aparece aqui."}
            action={canCreate ? <Button size="md" inline label="Criar dashboard" onPress={create} /> : undefined}
          />
        ) : (
          <EmptyState
            icon={<IconSearch color={t.accent} size={24} />}
            title="Nada com esse filtro"
            text="Tente outro nome ou veja todos os clientes."
            action={
              <Button
                size="sm"
                tone="secondary"
                inline
                label="Limpar filtros"
                onPress={() => {
                  setQuery("");
                  setClient(null);
                }}
              />
            }
          />
        )
      }
      renderItem={({ item, index }) => (
        <View style={{ flex: 1, maxWidth: cols > 1 ? (L.contentWidth - 12) / 2 : undefined }}>
          <DashboardCard
            item={item}
            index={index}
            pulse={ins.data?.pulse.find((p) => p.id === item.id)}
            onShare={canCreate ? () => router.push({ pathname: "/compartilhar", params: { id: item.id, nome: item.name } }) : undefined}
          />
        </View>
      )}
    />
  );
}
