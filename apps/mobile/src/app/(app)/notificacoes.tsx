// Notificações: a pessoa escolhe o que chega no celular. Por tipo (resumo da
// manhã, atenção, o que vai bem, oportunidades, tarefas novas, cliente abriu o
// dashboard), por dia (só dias úteis) e por dashboard (silenciar). Cada toque
// grava na hora; se a gravação falhar, a chave volta.

import { DEFAULT_NOTIFICATION_PREFS, type DashboardsResponse, type NotificationPrefs, type NotificationPrefsResponse } from "@vyz/shared";
import { router, Stack } from "expo-router";
import { useEffect, useState } from "react";
import { Alert, Linking, ScrollView, Text, View } from "react-native";
import { api } from "@/lib/api";
import { pushStatus, registerPush, type PushStatus } from "@/lib/push";
import { useApi } from "@/lib/query";
import { useWorkspace } from "@/lib/workspace";
import { IconAlert, IconBell, IconCalendar, IconChart, IconEye, IconListChecks, IconSpark, IconSun, IconTrendUp } from "@/ui/icons";
import { Button, Card, Chip, Divider, NavHeader, Notice, SectionHeader, SkeletonCard, ToggleRow } from "@/ui/kit";
import { useLayout } from "@/ui/layout";
import { Enter } from "@/ui/motion";
import { radius, type as typo, useTheme } from "@/ui/theme";

type Flag = Exclude<keyof NotificationPrefs, "mutedDashboardIds">;

export default function Notificacoes() {
  const t = useTheme();
  const L = useLayout();
  const { workspace, mode, shared } = useWorkspace();
  const client = mode === "client";
  const remote = useApi<NotificationPrefsResponse>("/notifications");
  const dash = useApi<DashboardsResponse>(!client && workspace ? `/workspaces/${workspace.id}/dashboards` : null);
  const [draft, setDraft] = useState<NotificationPrefs | null>(null);
  const [push, setPush] = useState<PushStatus>("undetermined");
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState<{ text: string; tone: "info" | "error" } | null>(null);

  useEffect(() => {
    void pushStatus().then(setPush);
  }, []);

  const prefs = draft ?? remote.data?.prefs ?? null;
  const dashboards = client ? shared.map((s) => ({ id: s.dashboardId, name: s.name, client: s.sharedBy })) : (dash.data?.dashboards ?? []).map((d) => ({ id: d.id, name: d.name, client: d.projectName || d.clientName }));

  const save = async (next: NotificationPrefs) => {
    const before = prefs ?? DEFAULT_NOTIFICATION_PREFS;
    setDraft(next);
    setMessage(null);
    try {
      const saved = await api<NotificationPrefsResponse>("/notifications", { method: "PUT", body: JSON.stringify(next) });
      setDraft(saved.prefs);
    } catch (err) {
      setDraft(before);
      setMessage({ text: (err as Error).message, tone: "error" });
    }
  };
  const flip = (key: Flag) => (value: boolean) => prefs && void save({ ...prefs, [key]: value });
  const mute = (id: string) => (on: boolean) => prefs && void save({ ...prefs, mutedDashboardIds: on ? prefs.mutedDashboardIds.filter((x) => x !== id) : [...prefs.mutedDashboardIds, id] });

  const enable = async () => {
    setBusy("push");
    const s = await registerPush();
    setPush(s);
    setBusy(null);
    if (s === "denied") Alert.alert("Notificações desligadas", "Para receber os avisos, permita as notificações do VYZ nos ajustes do celular.", [{ text: "Agora não", style: "cancel" }, { text: "Abrir ajustes", onPress: () => void Linking.openSettings() }]);
  };
  const test = async () => {
    setBusy("test");
    setMessage(null);
    try {
      await registerPush();
      await api("/push-tokens/test", { method: "POST", body: JSON.stringify({ workspaceId: workspace?.id ?? null }) });
      setMessage({ text: "Enviada. Ela chega em alguns segundos.", tone: "info" });
    } catch (err) {
      setMessage({ text: (err as Error).message, tone: "error" });
    } finally {
      setBusy(null);
    }
  };

  const on = push === "granted";
  const off = !on;
  // sem nenhum tipo de destaque ligado, o resumo da manhã não tem o que mandar
  const noTone = !!prefs && !prefs.attention && !prefs.wins && !prefs.ideas;

  return (
    <ScrollView style={{ flex: 1, backgroundColor: t.bg }} contentContainerStyle={[L.content, { paddingTop: L.top, paddingBottom: L.bottom, gap: 14 }]}>
      <Stack.Screen options={{ headerShown: false }} />
      <NavHeader title="Notificações" large onBack={() => (router.canGoBack() ? router.back() : router.replace("/"))} />

      <Enter>
        <Card style={{ gap: 14 }}>
          <View style={{ flexDirection: "row", gap: 12, alignItems: "center" }}>
            <View style={{ width: 44, height: 44, borderRadius: radius.md, backgroundColor: on ? t.goodSoft : t.surface2, alignItems: "center", justifyContent: "center" }}>
              <IconBell color={on ? t.good : t.fg2} size={21} />
            </View>
            <View style={{ flex: 1, gap: 2 }}>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                <Text style={{ color: t.fg, ...typo.heading, fontSize: 16.5 }}>{on ? "Ligadas neste celular" : push === "unavailable" ? "Indisponível aqui" : "Desligadas neste celular"}</Text>
                {on ? <Chip label="Ativo" tone="good" /> : null}
              </View>
              <Text style={{ color: t.fg2, fontSize: 13, lineHeight: 18 }}>{on ? "Tocar em um aviso abre a tela certa: o dashboard, o cliente ou o A Fazer." : push === "unavailable" ? "Os avisos chegam no app do celular. O que você escolher abaixo vale para ele." : "Ligue para receber os avisos que você escolher abaixo."}</Text>
            </View>
          </View>
          {off && push !== "unavailable" ? <Button size="md" label="Ligar notificações" busy={busy === "push"} onPress={enable} /> : null}
          {on ? <Button size="md" tone="secondary" label="Enviar notificação de teste" busy={busy === "test"} onPress={test} /> : null}
        </Card>
      </Enter>
      <Notice text={message?.text ?? remote.error} tone={message?.tone ?? "error"} onRetry={!message && remote.error ? remote.reload : undefined} />

      {!prefs ? (
        remote.loading ? (
          <View style={{ gap: 10 }}>
            <SkeletonCard lines={3} />
            <SkeletonCard lines={3} />
          </View>
        ) : null
      ) : (
        <>
          <Enter index={1} style={{ gap: 10 }}>
            <SectionHeader title="O que você recebe" caption="Um aviso por dia, de manhã, com o destaque mais importante" />
            <Card padded={false} style={{ gap: 0, overflow: "hidden" }}>
              <ToggleRow label="Resumo da manhã" caption="O destaque mais importante do dia, todo dia cedo" icon={<IconSun color={t.fg2} size={18} />} value={prefs.digest} onChange={flip("digest")} />
              <Divider inset={62} />
              <ToggleRow label="Atenção" caption="Quedas, verba sem resultado, custo subindo" icon={<IconAlert color={t.danger} size={18} />} value={prefs.attention} onChange={flip("attention")} disabled={!prefs.digest} />
              <Divider inset={62} />
              <ToggleRow label="Indo bem" caption="O que cresceu e vale manter" icon={<IconTrendUp color={t.good} size={18} />} value={prefs.wins} onChange={flip("wins")} disabled={!prefs.digest} />
              <Divider inset={62} />
              <ToggleRow label="Oportunidades" caption="Ideias do VYZ para melhorar o resultado" icon={<IconSpark color={t.accent} size={18} />} value={prefs.ideas} onChange={flip("ideas")} disabled={!prefs.digest} />
            </Card>
            {prefs.digest && noTone ? <Notice tone="info" text="Com os três tipos desligados, o resumo da manhã não tem o que mandar. Ligue pelo menos um." /> : null}
          </Enter>

          {!client ? (
            <Enter index={2} style={{ gap: 10 }}>
              <SectionHeader title="Trabalho e clientes" />
              <Card padded={false} style={{ gap: 0, overflow: "hidden" }}>
                <ToggleRow label="Tarefas novas" caption="Quando o VYZ cria tarefas no A Fazer" icon={<IconListChecks color={t.fg2} size={18} />} value={prefs.tasks} onChange={flip("tasks")} />
                <Divider inset={62} />
                <ToggleRow label="Cliente abriu o dashboard" caption="Uma vez por dia por pessoa, na hora em que ela abre" icon={<IconEye color={t.fg2} size={18} />} value={prefs.clientActivity} onChange={flip("clientActivity")} />
              </Card>
            </Enter>
          ) : null}

          <Enter index={3} style={{ gap: 10 }}>
            <SectionHeader title="Quando" />
            <Card padded={false} style={{ gap: 0, overflow: "hidden" }}>
              <ToggleRow label="Só em dias úteis" caption="Nada no sábado e no domingo" icon={<IconCalendar color={t.fg2} size={18} />} value={prefs.weekdaysOnly} onChange={flip("weekdaysOnly")} />
            </Card>
          </Enter>

          {dashboards.length > 0 ? (
            <Enter index={4} style={{ gap: 10 }}>
              <SectionHeader title="De quais dashboards" caption="Desligue os que você não quer acompanhar pelo celular" />
              <Card padded={false} style={{ gap: 0, overflow: "hidden" }}>
                {dashboards.map((d, i) => (
                  <View key={d.id}>
                    {i > 0 ? <Divider inset={62} /> : null}
                    <ToggleRow label={d.name} caption={d.client || undefined} icon={<IconChart color={t.fg2} size={18} />} value={!prefs.mutedDashboardIds.includes(d.id)} onChange={mute(d.id)} />
                  </View>
                ))}
              </Card>
            </Enter>
          ) : null}
        </>
      )}
    </ScrollView>
  );
}
