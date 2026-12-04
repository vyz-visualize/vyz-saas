// Entrar: e-mail e senha, Google e Apple (botão nativo no iPhone). Vale para
// os dois públicos: quem contrata o VYZ entra com a conta do painel; o cliente
// de um parceiro entra com o e-mail e a senha provisória que recebeu.

import * as AppleAuthentication from "expo-apple-authentication";
import { GoogleIcon } from "@/ui/GoogleIcon";
import { useState } from "react";
import { KeyboardAvoidingView, Linking, Platform, ScrollView, Text, View } from "react-native";
import { useAuth } from "@/lib/auth";
import { ENV } from "@/lib/env";
import { IconKey } from "@/ui/icons";
import { Button, Field, Notice, TextAction } from "@/ui/kit";
import { Enter } from "@/ui/motion";
import { useLayout } from "@/ui/layout";
import { elevation, radius, type, useTheme } from "@/ui/theme";
import { hideSplash } from "@/lib/splash";
import { Wordmark } from "@/ui/Wordmark";

/** Mesma altura do botão do Google (Button size "lg"); a Apple pede no mínimo 44. */
const APPLE_BUTTON_HEIGHT = 52;

export default function Entrar() {
  const t = useTheme();
  const auth = useAuth();
  const { gutter, insets } = useLayout();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState<"password" | "google" | "apple" | null>(null);
  const [error, setError] = useState<string | null>(null);

  const run = async (kind: "password" | "google" | "apple", fn: () => Promise<string | null>) => {
    setBusy(kind);
    setError(null);
    setError(await fn());
    setBusy(null);
  };

  return (
    <KeyboardAvoidingView onLayout={hideSplash} behavior={Platform.OS === "ios" ? "padding" : undefined} style={{ flex: 1, backgroundColor: t.bg }}>
      <ScrollView
        contentContainerStyle={{ flexGrow: 1, justifyContent: "center", paddingHorizontal: gutter, paddingTop: insets.top + 24, paddingBottom: insets.bottom + 24 }}
        keyboardShouldPersistTaps="handled"
      >
        <View style={{ width: "100%", maxWidth: 420, alignSelf: "center", gap: 14 }}>
          <View style={{ gap: 12, marginBottom: 14 }}>
            <Wordmark width={78} />
            <Text accessibilityRole="header" style={{ color: t.fg, ...type.display, fontSize: 32, lineHeight: 37, marginTop: 10 }}>
              Seus números,{"\n"}
              <Text style={{ color: t.accent }}>na palma da mão.</Text>
            </Text>
            <Text style={{ color: t.fg2, ...type.body }}>Entre com a mesma conta do painel e acompanhe receita, ROAS e campanhas de qualquer lugar.</Text>
          </View>
          <Enter>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 10, padding: 12, borderRadius: radius.md, backgroundColor: t.accentSoft }}>
              <IconKey color={t.accent} size={18} />
              <Text style={{ color: t.fg, fontSize: 13.5, lineHeight: 19, flex: 1 }}>Recebeu um acesso? Entre com o e-mail e a senha provisória que te enviaram.</Text>
            </View>
          </Enter>
          <View style={[{ backgroundColor: t.card, borderColor: t.line, borderWidth: 1, borderRadius: radius.lg, padding: 18, gap: 14 }, elevation(t, 2)]}>
            <Field label="E-mail" value={email} onChangeText={setEmail} autoCapitalize="none" autoComplete="email" keyboardType="email-address" textContentType="emailAddress" returnKeyType="next" />
            <Field label="Senha" value={password} onChangeText={setPassword} secureTextEntry autoComplete="password" textContentType="password" returnKeyType="go" onSubmitEditing={() => run("password", () => auth.signInWithPassword(email, password))} />
            <Notice text={error} />
            <Button label="Entrar" busy={busy === "password"} disabled={!!busy && busy !== "password"} onPress={() => run("password", () => auth.signInWithPassword(email, password))} />
            <View style={{ alignItems: "center" }}>
              <TextAction label="Esqueci a senha" onPress={() => void Linking.openURL(`${ENV.apiUrl}/recuperar-senha`)} />
            </View>
          </View>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 12, marginVertical: 4 }}>
            <View style={{ flex: 1, height: 1, backgroundColor: t.line }} />
            <Text style={{ color: t.fg3, ...type.caption }}>ou continue com</Text>
            <View style={{ flex: 1, height: 1, backgroundColor: t.line }} />
          </View>
          {/* Apple em cima do Google, com o mesmo tamanho (revisão da Apple, diretriz 4):
              largura total e 52 de altura, preto no tema claro e branco no escuro.
              O texto ("Iniciar sessão com a Apple") vem do iOS, no idioma do app (pt-BR). */}
          {Platform.OS === "ios" && (
            <View style={{ width: "100%", opacity: busy && busy !== "apple" ? 0.45 : 1 }} pointerEvents={busy ? "none" : "auto"}>
              <AppleAuthentication.AppleAuthenticationButton
                buttonType={AppleAuthentication.AppleAuthenticationButtonType.SIGN_IN}
                buttonStyle={t.scheme === "dark" ? AppleAuthentication.AppleAuthenticationButtonStyle.WHITE : AppleAuthentication.AppleAuthenticationButtonStyle.BLACK}
                cornerRadius={radius.md}
                style={{ width: "100%", height: APPLE_BUTTON_HEIGHT }}
                onPress={() => run("apple", auth.signInWithApple)}
              />
            </View>
          )}
          <Button tone="secondary" label="Continuar com Google" icon={<GoogleIcon />} busy={busy === "google"} disabled={!!busy && busy !== "google"} onPress={() => run("google", auth.signInWithGoogle)} />
          {Platform.OS === "android" && <Button tone="secondary" label="Continuar com Apple" busy={busy === "apple"} disabled={!!busy && busy !== "apple"} onPress={() => run("apple", auth.signInWithApple)} />}
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
