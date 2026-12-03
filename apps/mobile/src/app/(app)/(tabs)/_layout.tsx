// Abas do app, por visão, com a barra flutuante (ui/TabBar).
//   parceiro: Início · Dashboards · [VYZ no meio] · Destaques · Clientes
//   cliente:  Início · Destaques · Conta
// A barra fica por cima do conteúdo: cada tela deixa o espaço dela embaixo.
// A conta do parceiro abre pelo avatar do Início (tela por cima das abas).

import { Tabs } from "expo-router/js-tabs";
import { useWorkspace } from "@/lib/workspace";
import { IconGrid, IconHome, IconPulse, IconUser, IconUsers } from "@/ui/icons";
import { TabBar } from "@/ui/TabBar";
import { useTheme } from "@/ui/theme";

export default function TabsLayout() {
  const t = useTheme();
  const client = useWorkspace().mode === "client";
  return (
    <Tabs tabBar={(props) => <TabBar {...props} />} screenOptions={{ headerShown: false, sceneStyle: { backgroundColor: t.bg } }}>
      <Tabs.Screen name="index" options={{ title: "Início", tabBarIcon: ({ color }) => <IconHome color={color as string} /> }} />
      <Tabs.Protected guard={!client}>
        <Tabs.Screen name="dashboards" options={{ title: "Dashboards", tabBarIcon: ({ color }) => <IconGrid color={color as string} /> }} />
      </Tabs.Protected>
      <Tabs.Screen name="destaques" options={{ title: "Destaques", tabBarIcon: ({ color }) => <IconPulse color={color as string} /> }} />
      <Tabs.Protected guard={!client}>
        <Tabs.Screen name="clientes" options={{ title: "Clientes", tabBarIcon: ({ color }) => <IconUsers color={color as string} /> }} />
      </Tabs.Protected>
      <Tabs.Protected guard={client}>
        <Tabs.Screen name="perfil" options={{ title: "Conta", tabBarIcon: ({ color }) => <IconUser color={color as string} /> }} />
      </Tabs.Protected>
    </Tabs>
  );
}
