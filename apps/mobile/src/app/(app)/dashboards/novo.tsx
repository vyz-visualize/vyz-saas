// Criar um dashboard pelo app, em quatro passos curtos: objetivo, visual,
// cliente e contas, nome. As regras são as do site (limite e visuais do plano,
// conferidos de novo no servidor). No fim, o atalho para compartilhar com o
// cliente.

import type { CreateDashboardResponse, DashboardOptionsResponse } from "@vyz/shared";
import { router, Stack } from "expo-router";
import { useEffect, useState } from "react";
import { KeyboardAvoidingView, Platform, ScrollView, Text, View } from "react-native";
import Animated, { useAnimatedStyle, useSharedValue, withSpring } from "react-native-reanimated";
import { api } from "@/lib/api";
import { invalidateApi, useApi } from "@/lib/query";
import { useWorkspace } from "@/lib/workspace";
import { cardStyle } from "@/ui/cards";
import { IconCheck, IconLock, IconShare } from "@/ui/icons";
import { Button, Chip, Field, NavHeader, Notice, PillButton, SkeletonCard, tap, tapDone } from "@/ui/kit";
import { useLayout } from "@/ui/layout";
import { Enter, PressScale, SPRING_SOFT } from "@/ui/motion";
import { type as typo, useTheme } from "@/ui/theme";

const STEPS = ["Objetivo", "Visual", "Cliente e contas", "Nome"] as const;

function Option({ title, text, selected, locked, onPress, right }: { title: string; text?: string | null; selected: boolean; locked?: boolean; onPress: () => void; right?: string }) {
  const t = useTheme();
  return (
    <PressScale
      label={`${title}${locked ? ". Disponível em um plano acima" : ""}`}
      selected={selected}
      disabled={locked}
      onPress={() => {
        tap();
        onPress();
      }}
      style={[cardStyle(t), { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 14, borderColor: selected ? t.accent : t.line, borderWidth: selected ? 1.5 : 1, backgroundColor: selected ? t.accentSoft : t.surface, opacity: locked ? 0.55 : 1 }]}
    >
      <View style={{ flex: 1, gap: 2 }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
          <Text style={{ color: t.fg, ...typo.heading, flexShrink: 1 }} numberOfLines={1}>
            {title}
          </Text>
          {right ? <Chip label={right} tone="accent" /> : null}
        </View>
        {text ? <Text style={{ color: t.fg2, fontSize: 13, lineHeight: 18 }}>{text}</Text> : null}
      </View>
      {locked ? (
        <IconLock color={t.fg3} size={18} />
      ) : (
        <View style={{ width: 24, height: 24, borderRadius: 12, borderWidth: selected ? 0 : 1.5, borderColor: t.line, backgroundColor: selected ? t.accent : "transparent", alignItems: "center", justifyContent: "center" }}>
          {selected ? <IconCheck color={t.accentFg} size={15} strokeWidth={2.6} /> : null}
        </View>
      )}
    </PressScale>
  );
}

export default function NovoDashboard() {
  const t = useTheme();
  const L = useLayout();
  const { workspace } = useWorkspace();
  const base = workspace ? `/workspaces/${workspace.id}` : null;
  const { data, error: loadError, loading, reload } = useApi<DashboardOptionsResponse>(base && `${base}/dashboard-options`);
  const [step, setStep] = useState(0);
  const [objective, setObjective] = useState<string | null>(null);
  const [visual, setVisual] = useState<string | null>(null);
  const [client, setClient] = useState<string | null>(null);
  const [accounts, setAccounts] = useState<string[]>([]);
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [created, setCreated] = useState<string | null>(null);

  const progress = useSharedValue(0);
  useEffect(() => {
    progress.set(withSpring((created ? STEPS.length : step + 1) / STEPS.length, SPRING_SOFT));
  }, [step, created, progress]);
  const bar = useAnimatedStyle(() => ({ width: `${Math.round(progress.get() * 100)}%` }));

  const full = !!data && data.used >= data.limit;
  const clientId = client ?? data?.clients[0]?.id ?? null;
  const clientName = data?.clients.find((c) => c.id === clientId)?.name ?? "";
  // as contas do cliente escolhido e as que ainda não são de nenhum
  const options = (data?.accounts ?? []).filter((a) => !clientId || a.projectId === clientId || a.projectId === null);
  const picked = accounts.filter((id) => options.some((a) => a.id === id));
  const ready = [!!objective, !!visual, true, name.trim().length > 0][step];

  const back = () => {
    if (step > 0 && !created) return setStep(step - 1);
    if (router.canGoBack()) router.back();
    else router.replace("/dashboards");
  };

  const next = async () => {
    setError(null);
    if (step < STEPS.length - 1) {
      if (step === 2 && !name.trim()) setName(clientName || data?.objectives.find((o) => o.id === objective)?.label || "");
      return setStep(step + 1);
    }
    if (!base || !objective || !visual) return;
    setBusy(true);
    try {
      const res = await api<CreateDashboardResponse>(`${base}/dashboards`, { method: "POST", body: JSON.stringify({ name: name.trim(), objective, visual, projectId: clientId, accountIds: picked }) });
      tapDone();
      invalidateApi(base);
      setCreated(res.id);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={{ flex: 1, backgroundColor: t.bg }}>
      <Stack.Screen options={{ headerShown: false }} />
      <ScrollView contentContainerStyle={[L.content, { paddingTop: L.top, paddingBottom: 24, gap: 14, flexGrow: 1 }]} keyboardShouldPersistTaps="handled">
        <NavHeader title="Novo dashboard" caption={created ? "Pronto" : `Passo ${step + 1} de ${STEPS.length} · ${STEPS[step]}`} onBack={back} />
        <View style={{ height: 6, borderRadius: 3, backgroundColor: t.surface2, overflow: "hidden" }}>
          <Animated.View style={[{ height: 6, borderRadius: 3, backgroundColor: t.accent }, bar]} />
        </View>
        <Notice text={loadError} onRetry={loadError ? reload : undefined} />

        {loading ? (
          <View style={{ gap: 10 }}>
            <SkeletonCard lines={1} height={72} />
            <SkeletonCard lines={1} height={72} />
            <SkeletonCard lines={1} height={72} />
          </View>
        ) : null}

        {data && full && !created ? (
          <Notice tone="info" text={`Sua organização já usa os ${data.limit} dashboards do plano. Para criar mais, apague um que não usa ou mude de plano em Conta.`} />
        ) : null}

        {data && !full && !created ? (
          <Enter key={step} style={{ gap: 10 }}>
            {step === 0 ? (
              <>
                <Text style={{ color: t.fg, ...typo.title }}>O que este dashboard precisa mostrar?</Text>
                {data.objectives.map((o) => (
                  <Option key={o.id} title={o.label} text={o.hint} selected={objective === o.id} onPress={() => setObjective(o.id)} />
                ))}
              </>
            ) : null}
            {step === 1 ? (
              <>
                <Text style={{ color: t.fg, ...typo.title }}>Escolha o visual</Text>
                {data.visuals.map((v) => (
                  <Option key={v.id} title={v.name} text={v.description} selected={visual === v.id} locked={v.locked} onPress={() => setVisual(v.id)} />
                ))}
                {data.visuals.some((v) => v.locked) ? <Text style={{ color: t.fg3, fontSize: 12.5, lineHeight: 17 }}>Os visuais com cadeado fazem parte de um plano acima do seu.</Text> : null}
              </>
            ) : null}
            {step === 2 ? (
              <>
                <Text style={{ color: t.fg, ...typo.title }}>De qual cliente e de quais contas?</Text>
                {data.clients.length > 1 ? (
                  <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
                    {data.clients.map((c) => (
                      <PillButton key={c.id} label={c.name} selected={clientId === c.id} onPress={() => setClient(c.id)} />
                    ))}
                  </View>
                ) : clientName ? (
                  <Text style={{ color: t.fg2, fontSize: 14, lineHeight: 20 }}>Cliente: {clientName}</Text>
                ) : null}
                {options.length === 0 ? (
                  <Notice tone="info" text="Nenhuma conta ligada a este cliente ainda. O dashboard nasce com dados de exemplo; ligue as contas no painel, em vyzualize.com.br, para ver os números reais e poder compartilhar." />
                ) : (
                  options.map((a) => {
                    const on = picked.includes(a.id);
                    return <Option key={a.id} title={a.name} text={a.businessName} right={a.platformLabel} selected={on} onPress={() => setAccounts(on ? picked.filter((x) => x !== a.id) : [...picked, a.id])} />;
                  })
                )}
                {options.length > 0 && picked.length === 0 ? <Text style={{ color: t.fg3, fontSize: 12.5, lineHeight: 17 }}>Sem conta escolhida, o dashboard nasce com dados de exemplo.</Text> : null}
              </>
            ) : null}
            {step === 3 ? (
              <>
                <Text style={{ color: t.fg, ...typo.title }}>Como ele vai se chamar?</Text>
                <Field label="Nome do dashboard" value={name} onChangeText={setName} placeholder="Resultados de mídia" maxLength={80} returnKeyType="done" onSubmitEditing={() => void next()} />
                <Text style={{ color: t.fg2, fontSize: 13, lineHeight: 18 }}>É o nome que o cliente vê quando você compartilha.</Text>
              </>
            ) : null}
            <Notice text={error} />
          </Enter>
        ) : null}

        {created ? (
          <Enter style={{ gap: 14, flex: 1, justifyContent: "center", alignItems: "center", paddingVertical: 24 }}>
            <View style={{ width: 84, height: 84, borderRadius: 42, backgroundColor: t.goodSoft, alignItems: "center", justifyContent: "center" }}>
              <IconCheck color={t.good} size={40} strokeWidth={2.4} />
            </View>
            <Text accessibilityRole="header" style={{ color: t.fg, ...typo.title, textAlign: "center" }}>
              {name.trim()} está pronto
            </Text>
            <Text style={{ color: t.fg2, fontSize: 14.5, lineHeight: 21, textAlign: "center", maxWidth: 320 }}>Abra para ver os números ou já libere o acesso do cliente, pelo app e pelo navegador.</Text>
            <View style={{ alignSelf: "stretch", gap: 10, marginTop: 6 }}>
              {picked.length > 0 ? <Button label="Compartilhar com o cliente" icon={<IconShare color={t.accentFg} size={19} />} onPress={() => router.replace({ pathname: "/compartilhar", params: { id: created, nome: name.trim() } })} /> : null}
              <Button tone={picked.length > 0 ? "secondary" : "primary"} label="Abrir dashboard" onPress={() => router.replace({ pathname: "/dashboards/[id]", params: { id: created } })} />
            </View>
          </Enter>
        ) : null}
      </ScrollView>

      {data && !full && !created ? (
        <View style={[L.content, { paddingTop: 10, paddingBottom: L.insets.bottom + 14, backgroundColor: t.bg }]}>
          <Button label={step === STEPS.length - 1 ? "Criar dashboard" : "Continuar"} disabled={!ready} busy={busy} onPress={() => void next()} />
        </View>
      ) : null}
    </KeyboardAvoidingView>
  );
}
