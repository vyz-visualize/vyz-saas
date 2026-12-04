// Área logada. Primeiro descobre quem entrou (parceiro ou cliente de um
// parceiro) e, se a senha ainda é a provisória, pede uma nova antes de tudo.
// Depois, as abas e as telas que abrem por cima delas: dashboard, criar
// dashboard, compartilhar com o cliente, cliente, A Fazer, a conversa com o
// VYZ, a conta e as notificações.
// Tocar numa notificação abre a tela dela (dashboard, cliente ou A Fazer).

import { Image } from "expo-image";
import { router, Stack } from "expo-router";
import { useEffect, useState } from "react";
import { View } from "react-native";
import { useAuth } from "@/lib/auth";
import { onPushOpen } from "@/lib/push";
import { hideSplash } from "@/lib/splash";
import { useWorkspace, WorkspaceProvider } from "@/lib/workspace";
import { NewPassword } from "@/screens/NewPassword";
import { Button, Notice } from "@/ui/kit";
import { useLayout } from "@/ui/layout";
import { Fade, Pulse } from "@/ui/motion";
import { useTheme } from "@/ui/theme";
import { SPLASH_WIDTH } from "@/ui/Wordmark";

/** Para onde a notificação tocada leva. */
function openPush(data: Record<string, unknown>) {
  const str = (v: unknown) => (typeof v === "string" && v ? v : null);
  const dashboardId = str(data.dashboardId);
  const clientId = str(data.clientId);
  if (data.screen === "a-fazer") return router.push("/a-fazer");
  if (data.screen === "cliente" && clientId) return router.push({ pathname: "/clientes/[id]", params: { id: clientId } });
  if (dashboardId) {
    return router.push({ pathname: "/dashboards/[id]", params: { id: dashboardId, ...(str(data.campaignId) ? { campanha: str(data.campaignId)! } : {}), ...(str(data.metric) ? { metrica: str(data.metric)! } : {}) } });
  }
  router.push("/destaques");
}

/** Enquanto não se sabe quem entrou: o logo da abertura, pulsando (ou o erro, com tentar de novo e sair). */
function Opening() {
  const t = useTheme();
  const L = useLayout();
  const auth = useAuth();
  const { error, refresh } = useWorkspace();
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (error) hideSplash();
  }, [error]);
  return (
    <View style={{ flex: 1, backgroundColor: t.bg, alignItems: "center", justifyContent: "center", padding: L.gutter }}>
      {error ? (
        <Fade style={{ width: "100%", maxWidth: 420, gap: 12 }}>
          <Notice text={error} />
          <Button
            label="Tentar de novo"
            busy={busy}
            onPress={async () => {
              setBusy(true);
              await refresh();
              setBusy(false);
            }}
          />
          <Button tone="ghost" label="Sair" onPress={() => void auth.signOut()} />
        </Fade>
      ) : (
        // a mesma imagem da abertura nativa, no mesmo lugar e tamanho: a pessoa vê um logo só, que passa a pulsar enquanto
        // carrega. A abertura nativa só sai depois que esta imagem aparece.
        <Pulse>
          <Image source={require("@/assets/images/splash-icon.png")} style={{ width: SPLASH_WIDTH, height: SPLASH_WIDTH }} contentFit="contain" onDisplay={hideSplash} accessibilityLabel="VYZ" />
        </Pulse>
      )}
    </View>
  );
}

function Screens() {
  const t = useTheme();
  const { me } = useWorkspace();
  // a troca da senha provisória vale na hora, mesmo antes de a sessão renovar
  const [passwordSet, setPasswordSet] = useState(false);
  const ready = !!me && !(me.mustSetPassword && !passwordSet);
  useEffect(() => {
    if (!ready) return;
    return onPushOpen(openPush);
  }, [ready]);
  useEffect(() => {
    if (me) hideSplash();
  }, [me]);
  if (!me) return <Opening />;
  if (me.mustSetPassword && !passwordSet) return <NewPassword onDone={() => setPasswordSet(true)} />;
  return (
    <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: t.bg } }}>
      <Stack.Screen name="(tabs)" />
      <Stack.Screen name="dashboards/[id]" />
      <Stack.Screen name="dashboards/novo" />
      <Stack.Screen name="clientes/[id]" />
      <Stack.Screen name="a-fazer" />
      <Stack.Screen name="conta" />
      <Stack.Screen name="notificacoes" />
      <Stack.Screen name="compartilhar" options={{ presentation: "modal" }} />
      <Stack.Screen name="vyz" options={{ animation: "slide_from_bottom" }} />
    </Stack>
  );
}

export default function AppLayout() {
  return (
    <WorkspaceProvider>
      <Screens />
    </WorkspaceProvider>
  );
}
