// A Fazer: as tarefas abertas do workspace, por prioridade e prazo. Tocar no
// círculo conclui; tocar na tarefa abre o que fazer com ela: vou fazer, já fiz
// ou ignorar. As tarefas que o VYZ cria a partir dos dados chegam com o selo
// "Novo". O VYZ só sugere: tarefa com mudança de campanha mostra o "de → para"
// e o passo a passo, e quem faz a mudança é a pessoa, no gerenciador da
// plataforma. Nada é aplicado na conta de anúncios por aqui.

import { TASK_PRIORITY_LABEL, TASK_SITUATION_LABEL, TASK_STAGE_LABEL, TASK_STATUS_LABEL, type ApiTask, type ApiTaskStatus, type ApiTaskSuggestion, type TaskPatchResponse, type TasksResponse } from "@vyz/shared";
import { router, Stack } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { FlatList, Linking, Pressable, RefreshControl, StyleSheet, Text, View } from "react-native";
import { api } from "@/lib/api";
import { useWorkspace } from "@/lib/workspace";
import { IconCheck, IconClock, IconListChecks } from "@/ui/icons";
import { Button, Chip, EmptyState, NavHeader, Notice, Sheet, SkeletonCard, tap, tapDone, type ChipTone } from "@/ui/kit";
import { useLayout } from "@/ui/layout";
import { elevation, HIT, radius, useTheme } from "@/ui/theme";

const PRIORITY_TONE: Record<ApiTask["priority"], ChipTone> = { alta: "bad", media: "accent", baixa: "neutral" };
const shortDate = (iso: string | null) => (iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}` : null);

function TaskItem({ task, canEdit, onDone, onOpen }: { task: ApiTask; canEdit: boolean; onDone: () => void; onOpen: () => void }) {
  const t = useTheme();
  const late = task.situation === "atrasado";
  const prio = task.priority === "alta" ? t.danger : task.priority === "media" ? t.accent : t.fg3;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${task.title}. Prioridade ${TASK_PRIORITY_LABEL[task.priority]}. ${TASK_SITUATION_LABEL[task.situation]}`}
      onPress={() => {
        tap();
        onOpen();
      }}
      style={({ pressed }) => ({
        flexDirection: "row",
        gap: 4,
        paddingVertical: 12,
        paddingRight: 14,
        paddingLeft: 4,
        borderRadius: radius.lg,
        backgroundColor: pressed ? t.surface2 : t.card,
        borderWidth: StyleSheet.hairlineWidth * 2,
        borderColor: t.line,
        ...elevation(t, 1),
      })}
    >
      {/* o círculo de concluir tem a área de toque inteira (44 pt), maior que o desenho */}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Concluir ${task.title}`}
        disabled={!canEdit}
        onPress={() => {
          tapDone();
          onDone();
        }}
        style={({ pressed }) => ({ width: HIT, height: HIT, alignItems: "center", justifyContent: "center", opacity: canEdit ? 1 : 0.5, marginTop: -8 })}
      >
        {({ pressed }) => (
          <View style={{ width: 24, height: 24, borderRadius: 12, borderWidth: 2, borderColor: prio, backgroundColor: pressed ? prio : "transparent", alignItems: "center", justifyContent: "center" }}>{pressed ? <IconCheck color={t.card} size={14} strokeWidth={3} /> : null}</View>
        )}
      </Pressable>
      <View style={{ flex: 1, gap: 8 }}>
        <Text style={{ color: t.fg, fontSize: 15.5, fontWeight: "700", lineHeight: 21 }}>{task.title}</Text>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6, alignItems: "center" }}>
          {task.isNew && <Chip label="Novo" tone="accent" />}
          {task.suggestion ? <Chip label="Como fazer" tone="good" /> : null}
          <Chip label={TASK_PRIORITY_LABEL[task.priority]} tone={PRIORITY_TONE[task.priority]} />
          <Chip label={TASK_STATUS_LABEL[task.status]} />
          {task.projectName ? <Chip label={task.projectName} /> : null}
        </View>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
          <IconClock color={late ? t.danger : t.fg3} size={13} />
          <Text style={{ color: late ? t.danger : t.fg2, fontSize: 12.5, lineHeight: 17, fontWeight: late ? "700" : "500" }}>
            {task.dueDate ? `${TASK_SITUATION_LABEL[task.situation]} · ${shortDate(task.dueDate)}` : TASK_SITUATION_LABEL[task.situation]}
          </Text>
        </View>
      </View>
    </Pressable>
  );
}

/** A sugestão do VYZ para a campanha: o que mudar, de → para, o passo a passo e o atalho do gerenciador. */
function Suggestion({ s }: { s: ApiTaskSuggestion }) {
  const t = useTheme();
  return (
    <View style={{ gap: 12, padding: 14, borderRadius: radius.md, borderWidth: 1, borderColor: t.line, backgroundColor: t.surface2, marginTop: 4 }}>
      <View style={{ gap: 6 }}>
        <Text style={{ color: t.accent, fontSize: 11.5, lineHeight: 15, fontWeight: "700", letterSpacing: 0.5, textTransform: "uppercase" }}>Sugestão do VYZ</Text>
        <Text style={{ color: t.fg, fontSize: 15, lineHeight: 21, fontWeight: "700" }}>{s.text}</Text>
      </View>
      <View accessible accessibilityLabel={`De ${s.from} para ${s.to}`} style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 8 }}>
        <Chip label={s.from} />
        <Text style={{ color: t.fg2, fontSize: 14 }}>→</Text>
        <Chip label={s.to} tone="accent" />
      </View>
      <View style={{ gap: 8 }}>
        <Text style={{ color: t.fg, fontSize: 13.5, lineHeight: 18, fontWeight: "700" }}>Como fazer</Text>
        {s.steps.map((step, i) => (
          <View key={step} style={{ flexDirection: "row", gap: 8 }}>
            <Text style={{ color: t.fg2, fontSize: 13.5, lineHeight: 19, fontWeight: "700", width: 16, fontVariant: ["tabular-nums"] }}>{i + 1}.</Text>
            <Text style={{ flex: 1, color: t.fg, fontSize: 13.5, lineHeight: 19 }}>{step}</Text>
          </View>
        ))}
      </View>
      <Button size="sm" tone="secondary" label={`Abrir o ${s.managerName}`} onPress={() => void Linking.openURL(s.managerUrl)} />
      <Text style={{ color: t.fg2, fontSize: 12.5, lineHeight: 17 }}>O VYZ só sugere: ele não mexe na sua conta de anúncios. Você decide se faz a mudança.</Text>
    </View>
  );
}

export default function AFazer() {
  const t = useTheme();
  const L = useLayout();
  const { workspace } = useWorkspace();
  const ws = workspace?.id;
  const [data, setData] = useState<TasksResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [open, setOpen] = useState<ApiTask | null>(null);

  const load = useCallback(async () => {
    if (!ws) return;
    setLoading(true);
    try {
      setData(await api<TasksResponse>(`/workspaces/${ws}/tasks?abertas=1`));
      setError(null);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  }, [ws]);

  useEffect(() => {
    void load();
  }, [load]);

  async function setStatus(task: ApiTask, status: ApiTaskStatus) {
    if (!ws || status === task.status) return;
    const before = data;
    const closes = status === "concluido" || status === "cancelado";
    setData((d) => (d ? { ...d, tasks: closes ? d.tasks.filter((x) => x.id !== task.id) : d.tasks.map((x) => (x.id === task.id ? { ...x, status, isNew: false } : x)) } : d));
    try {
      await api<TaskPatchResponse>(`/workspaces/${ws}/tasks/${task.id}`, { method: "PATCH", body: JSON.stringify({ status }) });
    } catch (err) {
      setData(before);
      setError((err as Error).message);
    }
  }

  /** Fecha a folha e muda o status (vou fazer, já fiz, ignorar, deixar para depois). */
  function answer(task: ApiTask, status: ApiTaskStatus) {
    setOpen(null);
    if (status === "concluido") tapDone();
    else tap();
    void setStatus(task, status);
  }

  const tasks = data?.tasks ?? [];
  const late = tasks.filter((x) => x.situation === "atrasado").length;

  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <Stack.Screen options={{ headerShown: false }} />
      <FlatList
        contentContainerStyle={[L.content, { paddingTop: L.top, paddingBottom: L.bottom, gap: 10 }]}
        data={tasks}
        keyExtractor={(x) => x.id}
        refreshControl={<RefreshControl refreshing={loading && !!data} onRefresh={() => void load()} tintColor={t.accent} colors={[t.accent]} progressBackgroundColor={t.surface} />}
        ListHeaderComponent={
          <View style={{ gap: 12, marginBottom: 6 }}>
            <NavHeader
              large
              title="A Fazer"
              caption={data ? `${tasks.length} ${tasks.length === 1 ? "aberta" : "abertas"}${late ? ` · ${late} ${late === 1 ? "atrasada" : "atrasadas"}` : ""}` : " "}
              onBack={() => (router.canGoBack() ? router.back() : router.replace("/"))}
            />
            <Notice text={error} onRetry={() => void load()} />
          </View>
        }
        ListEmptyComponent={
          loading && !data ? (
            error ? undefined : (
              <View style={{ gap: 10 }}>
                <SkeletonCard lines={2} height={92} />
                <SkeletonCard lines={2} height={92} />
                <SkeletonCard lines={2} height={92} />
              </View>
            )
          ) : data ? (
            <EmptyState icon={<IconListChecks color={t.accent} size={26} />} title="Nada a fazer por enquanto" text="Quando os números de um dashboard mudarem, o VYZ cria a tarefa aqui." />
          ) : undefined
        }
        renderItem={({ item }) => <TaskItem task={item} canEdit={!!data?.canEdit} onDone={() => void setStatus(item, "concluido")} onOpen={() => setOpen(item)} />}
      />

      <Sheet
        open={!!open}
        onClose={() => setOpen(null)}
        title={open?.title}
        caption={open ? [TASK_STAGE_LABEL[open.stage], open.projectName, open.source === "insight" ? "Criada pelo VYZ a partir dos dados" : null].filter(Boolean).join(" · ") : undefined}
      >
        {open && (
          <>
            {open.detail ? <Text style={{ color: t.fg, fontSize: 14.5, lineHeight: 21 }}>{open.detail}</Text> : null}
            {open.suggestion ? <Suggestion s={open.suggestion} /> : null}
            {data?.canEdit ? (
              <View style={{ gap: 8, marginTop: 6 }}>
                <Button size="md" label={open.suggestion ? "Já fiz" : "Marcar como feita"} icon={<IconCheck color={t.accentFg} size={17} strokeWidth={2.6} />} onPress={() => answer(open, "concluido")} />
                <View style={{ flexDirection: "row", gap: 8 }}>
                  <View style={{ flex: 1 }}>
                    <Button size="md" tone="secondary" label="Ignorar" onPress={() => answer(open, "cancelado")} />
                  </View>
                  <View style={{ flex: 1 }}>
                    {open.status === "planejado" ? (
                      <Button size="md" tone="secondary" label="Vou fazer" onPress={() => answer(open, "em_andamento")} />
                    ) : (
                      <Button size="md" tone="secondary" label="Não agora" onPress={() => answer(open, "planejado")} />
                    )}
                  </View>
                </View>
                <Text style={{ color: t.fg2, fontSize: 12.5, lineHeight: 17, textAlign: "center" }}>
                  {open.status === "em_andamento" ? "Em andamento. " : ""}Feita ou ignorada, a tarefa sai desta lista.
                </Text>
              </View>
            ) : (
              <Notice tone="info" text="Seu acesso é só de leitura." />
            )}
          </>
        )}
      </Sheet>
    </View>
  );
}
