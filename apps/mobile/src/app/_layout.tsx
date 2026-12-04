// Raiz do app: sessão e navegação. Sem login, só a tela de entrar (o app não
// tem modo convidado).

import { Stack } from "expo-router";
import { useEffect } from "react";
import { AuthProvider, useAuth } from "@/lib/auth";
import { hideSplash } from "@/lib/splash";
import { useTheme } from "@/ui/theme";

function Navigation() {
  const { session, ready } = useAuth();
  const t = useTheme();
  // quem tira a abertura nativa é a primeira tela, quando já está desenhada; isto é só a garantia
  useEffect(() => {
    if (!ready) return;
    const timer = setTimeout(hideSplash, 2500);
    return () => clearTimeout(timer);
  }, [ready]);
  if (!ready) return null;
  return (
    <Stack screenOptions={{ headerStyle: { backgroundColor: t.bg }, headerTintColor: t.fg, contentStyle: { backgroundColor: t.bg } }}>
      <Stack.Protected guard={!session}>
        <Stack.Screen name="entrar" options={{ headerShown: false }} />
      </Stack.Protected>
      <Stack.Protected guard={!!session}>
        <Stack.Screen name="(app)" options={{ headerShown: false }} />
      </Stack.Protected>
    </Stack>
  );
}

export default function RootLayout() {
  return (
    <AuthProvider>
      <Navigation />
    </AuthProvider>
  );
}
