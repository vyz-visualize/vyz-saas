// Primeiro acesso de quem recebeu o login de um parceiro: a senha provisória
// foi vista por quem compartilhou, então o app pede uma nova, que só a pessoa
// conhece, antes de mostrar qualquer coisa.

import { useState } from "react";
import { KeyboardAvoidingView, Platform, ScrollView, Text, View } from "react-native";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { supabase } from "@/lib/supabase";
import { useWorkspace } from "@/lib/workspace";
import { IconLock } from "@/ui/icons";
import { BrandMark, Button, Field, Notice, tapDone } from "@/ui/kit";
import { useLayout } from "@/ui/layout";
import { Enter } from "@/ui/motion";
import { elevation, radius, type as typo, useTheme } from "@/ui/theme";

export function NewPassword({ onDone }: { onDone: () => void }) {
  const t = useTheme();
  const { gutter, insets } = useLayout();
  const auth = useAuth();
  const { me, shared, refresh } = useWorkspace();
  const [password, setPassword] = useState("");
  const [again, setAgain] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const from = shared[0];

  const save = async () => {
    if (password.length < 8) return setError("A senha precisa ter pelo menos 8 caracteres.");
    if (password !== again) return setError("As duas senhas não estão iguais.");
    setBusy(true);
    setError(null);
    try {
      await api("/account/password", { method: "POST", body: JSON.stringify({ password }) });
      tapDone();
      onDone();
      // a sessão renovada já sai sem a marca de senha provisória
      await supabase.auth.refreshSession().catch(() => {});
      void refresh();
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  };

  return (
    <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={{ flex: 1, backgroundColor: t.bg }}>
      <ScrollView contentContainerStyle={{ flexGrow: 1, justifyContent: "center", paddingHorizontal: gutter, paddingTop: insets.top + 24, paddingBottom: insets.bottom + 24 }} keyboardShouldPersistTaps="handled">
        <View style={{ width: "100%", maxWidth: 420, alignSelf: "center", gap: 16 }}>
          <Enter>
            <View style={{ gap: 12 }}>
              {from ? <BrandMark name={from.sharedBy} logoUrl={from.brand.logoUrl} color={from.brand.color} size={56} /> : null}
              <Text accessibilityRole="header" style={{ color: t.fg, ...typo.display, fontSize: 28, lineHeight: 33 }}>
                Crie a sua senha
              </Text>
              <Text style={{ color: t.fg2, ...typo.body }}>
                {from ? `${from.sharedBy} liberou o seu acesso. ` : ""}A senha que você recebeu é provisória. Escolha uma nova, que só você conhece, para continuar.
              </Text>
            </View>
          </Enter>
          <Enter index={1}>
            <View style={[{ backgroundColor: t.card, borderColor: t.line, borderWidth: 1, borderRadius: radius.lg, padding: 18, gap: 14 }, elevation(t, 2)]}>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
                <IconLock color={t.accent} size={18} />
                <Text style={{ color: t.fg2, fontSize: 13.5, lineHeight: 18, flex: 1 }} numberOfLines={1}>
                  {me?.user.email}
                </Text>
              </View>
              <Field label="Nova senha" value={password} onChangeText={setPassword} secureTextEntry autoComplete="new-password" textContentType="newPassword" returnKeyType="next" />
              <Field label="Repita a senha" value={again} onChangeText={setAgain} secureTextEntry autoComplete="new-password" textContentType="newPassword" returnKeyType="go" onSubmitEditing={save} />
              <Notice text={error} />
              <Button label="Salvar e continuar" busy={busy} onPress={save} />
            </View>
          </Enter>
          <Button tone="ghost" size="md" label="Sair" onPress={() => void auth.signOut()} />
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
