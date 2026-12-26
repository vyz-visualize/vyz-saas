// Clientes: a carteira do parceiro pela situação de uso. Quem está abrindo o
// que foi entregue, quem esfriou e quem nunca abriu, com busca e filtro. Tocar
// abre o cliente por dentro (dashboards, pessoas com acesso e as visitas).

import { CLIENT_STATUS_LABEL, type ApiClientStatus, type ClientsResponse } from "@vyz/shared";
import { useState } from "react";
import { FlatList, RefreshControl, ScrollView, View } from "react-native";
import { useApi } from "@/lib/query";
import { useWorkspace } from "@/lib/workspace";
import { ClientRow } from "@/ui/cards";
import { IconSearch, IconUsers } from "@/ui/icons";
import { EmptyState, Notice, PillButton, ScreenHeader, SearchField, SkeletonCard } from "@/ui/kit";
import { useLayout } from "@/ui/layout";
import { useTheme } from "@/ui/theme";

const ORDER: ApiClientStatus[] = ["parado", "esfriando", "nunca_abriu", "usando", "sem_link"];
const fold = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

export default function Clientes() {
  const t = useTheme();
  const L = useLayout();
  const { workspace } = useWorkspace();
  const { data, error, loading, reload } = useApi<ClientsResponse>(workspace ? `/workspaces/${workspace.id}/clients` : null);
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState<ApiClientStatus | null>(null);
  const [pulling, setPulling] = useState(false);

  const all = data?.clients ?? [];
  const present = ORDER.filter((s) => all.some((c) => c.status === s));
  const q = fold(query.trim());
  // quem precisa de atenção primeiro: parado, esfriando, nunca abriu
  const list = all.filter((c) => (!status || c.status === status) && (!q || fold(c.name).includes(q))).sort((a, b) => ORDER.indexOf(a.status) - ORDER.indexOf(b.status) || a.name.localeCompare(b.name, "pt-BR"));
  const using = all.filter((c) => c.status === "usando").length;

  const pull = async () => {
    setPulling(true);
    await reload();
    setPulling(false);
  };

  return (
    <FlatList
      key={L.wide ? 2 : 1}
      numColumns={L.wide ? 2 : 1}
      columnWrapperStyle={L.wide ? { gap: 12 } : undefined}
      style={{ flex: 1, backgroundColor: t.bg }}
      contentContainerStyle={[L.content, { paddingTop: L.top, paddingBottom: L.tabBarSpace, gap: 10 }]}
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="on-drag"
      data={list}
      keyExtractor={(c) => c.id}
      refreshControl={<RefreshControl refreshing={pulling} onRefresh={pull} tintColor={t.accent} colors={[t.accent]} progressBackgroundColor={t.surface} />}
      ListHeaderComponent={
        <View style={{ gap: 12, marginBottom: 4 }}>
          <ScreenHeader title="Clientes" caption={data && all.length > 0 ? `${using} de ${all.length} abriram um dashboard nos últimos 7 dias` : "Quem está usando o que você entrega"} />
          <Notice text={error} onRetry={error ? reload : undefined} />
          {all.length > 4 ? <SearchField value={query} onChangeText={setQuery} placeholder="Buscar cliente" /> : null}
          {present.length > 1 ? (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" style={{ marginHorizontal: -L.gutter }} contentContainerStyle={{ paddingHorizontal: L.gutter, gap: 8 }}>
              <PillButton label={`Todos · ${all.length}`} selected={status === null} onPress={() => setStatus(null)} />
              {present.map((s) => (
                <PillButton key={s} label={`${CLIENT_STATUS_LABEL[s]} · ${all.filter((c) => c.status === s).length}`} selected={status === s} onPress={() => setStatus(status === s ? null : s)} />
              ))}
            </ScrollView>
          ) : null}
        </View>
      }
      ListEmptyComponent={
        error ? undefined : loading || !workspace ? (
          <View style={{ gap: 10 }}>
            <SkeletonCard lines={1} height={76} />
            <SkeletonCard lines={1} height={76} />
            <SkeletonCard lines={1} height={76} />
          </View>
        ) : all.length === 0 ? (
          <EmptyState icon={<IconUsers color={t.accent} size={26} />} title="Nenhum cliente ainda" text="Cada cliente é um workspace do painel. Crie o primeiro em vyzualize.com.br e ele aparece aqui com os dashboards dele." />
        ) : (
          <EmptyState icon={<IconSearch color={t.accent} size={24} />} title="Nada com esse filtro" text="Tente outro nome ou outra situação." />
        )
      }
      renderItem={({ item, index }) => (
        <View style={{ flex: 1, maxWidth: L.wide ? (L.contentWidth - 12) / 2 : undefined }}>
          <ClientRow client={item} index={index} />
        </View>
      )}
    />
  );
}
