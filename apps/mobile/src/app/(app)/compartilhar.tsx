// Compartilhar um dashboard com o cliente. O parceiro diz para quem é e sai o link, com a
// mensagem pronta: o cliente abre, entra com a conta dele (Apple, Google ou e-mail) e o
// dashboard aparece no app dele, sem ninguém criar login e senha. Quem preferir já entregar o
// login pronto informa o e-mail da pessoa: o VYZ gera a senha provisória, trocada no primeiro
// acesso. A tela manda tudo pelo compartilhar do celular (WhatsApp, e-mail).
// Embaixo, quem já tem acesso e o "tirar acesso".
// O acesso do cliente não ocupa usuário do plano e mostra só este dashboard.

import { shareMessage, type DashboardAccessResponse, type GrantAccessResponse } from "@vyz/shared";
import { router, Stack, useLocalSearchParams } from "expo-router";
import { useState, type ReactNode } from "react";
import { KeyboardAvoidingView, Platform, ScrollView, Share, Text, View } from "react-native";
import { api } from "@/lib/api";
import { noteClientLinkShared } from "@/lib/store-review";
import { invalidateApi, useApi } from "@/lib/query";
import { useWorkspace } from "@/lib/workspace";
import { IconCheck, IconClose, IconKey, IconLink, IconMail, IconPhone, IconShare } from "@/ui/icons";
import { Button, Card, Divider, Field, IconButton, Notice, SectionHeader, SkeletonCard, tapDone, ToggleRow } from "@/ui/kit";
import { useLayout } from "@/ui/layout";
import { Enter, Fade } from "@/ui/motion";
import { PeopleList } from "@/ui/people";
import { radius, type as typo, useTheme } from "@/ui/theme";

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * O texto que vai para o cliente, pronto para o WhatsApp ou o e-mail. Sem o nome das
 * lojas (a revisão da Apple recusa citar outra plataforma): os links, quando existem,
 * já dizem qual é qual.
 */
function messageFor(dashboard: string, who: string, g: GrantAccessResponse): string {
  // sem login criado aqui: a mesma mensagem do site, com o link e o caminho do app (a pessoa entra com a conta dela)
  if (!g.login) return shareMessage({ dashboard, recipient: who, url: g.url });
  const lines = [`Olá, ${who.split(" ")[0]}! O dashboard "${dashboard}" está liberado para você.`, ""];
  const stores = [g.stores.appStore, g.stores.playStore].filter(Boolean);
  lines.push("No celular, pelo app Vyzualize:", stores.length ? `1. Baixe o app\n${stores.join("\n")}` : "1. Baixe o app Vyzualize na loja de aplicativos do seu celular");
  if (g.login.password) lines.push(`2. Entre com o e-mail ${g.login.email}`, `3. Use a senha provisória: ${g.login.password}`, "", "O app pede uma senha nova no primeiro acesso. A provisória vale por 7 dias.");
  else lines.push(`2. Entre com o e-mail ${g.login.email} e a senha que você já usa`);
  lines.push("", `No navegador: ${g.url}`);
  return lines.join("\n");
}

function Secret({ label, value, icon, mono }: { label: string; value: string; icon: ReactNode; mono?: boolean }) {
  const t = useTheme();
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 14, paddingVertical: 12 }}>
      <View style={{ width: 36, height: 36, borderRadius: radius.sm, backgroundColor: t.surface2, alignItems: "center", justifyContent: "center" }}>{icon}</View>
      <View style={{ flex: 1, gap: 1 }}>
        <Text style={{ color: t.fg2, ...typo.overline, fontSize: 10.5 }}>{label}</Text>
        <Text selectable style={{ color: t.fg, fontSize: mono ? 19 : 15.5, lineHeight: mono ? 25 : 21, fontWeight: mono ? "800" : "600", letterSpacing: mono ? 0.6 : 0, fontVariant: ["tabular-nums"] }} numberOfLines={mono ? 1 : 2}>
          {value}
        </Text>
      </View>
    </View>
  );
}

function Step({ n, text }: { n: number; text: string }) {
  const t = useTheme();
  return (
    <View style={{ flexDirection: "row", gap: 10, alignItems: "flex-start" }}>
      <View style={{ width: 22, height: 22, borderRadius: 11, backgroundColor: t.accentSoft, alignItems: "center", justifyContent: "center", marginTop: 1 }}>
        <Text style={{ color: t.accent, fontSize: 12, fontWeight: "800" }}>{n}</Text>
      </View>
      <Text style={{ color: t.fg2, fontSize: 14, lineHeight: 20, flex: 1 }}>{text}</Text>
    </View>
  );
}

export default function Compartilhar() {
  const t = useTheme();
  const L = useLayout();
  const { id, nome } = useLocalSearchParams<{ id: string; nome?: string }>();
  const { workspace } = useWorkspace();
  const access = useApi<DashboardAccessResponse>(id ? `/dashboards/${id}/access` : null);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [hideSpend, setHideSpend] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<{ granted: GrantAccessResponse; who: string } | null>(null);
  const dashboard = nome || "Dashboard";
  const canShare = access.data?.canShare ?? true;

  const changed = () => {
    void access.reload();
    if (workspace) {
      invalidateApi(`/workspaces/${workspace.id}/dashboards`);
      invalidateApi(`/workspaces/${workspace.id}/clients`);
    }
  };

  const submit = async () => {
    const who = name.trim();
    const mail = email.trim().toLowerCase();
    if (!who) return setError("Diga para quem é este acesso.");
    if (mail && !EMAIL.test(mail)) return setError("Confira o e-mail.");
    setBusy(true);
    setError(null);
    try {
      const granted = await api<GrantAccessResponse>(`/dashboards/${id}/access`, { method: "POST", body: JSON.stringify({ name: who, email: mail || null, hideSpend }) });
      tapDone();
      setResult({ granted, who });
      setName("");
      setEmail("");
      changed();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const send = () => {
    if (!result) return;
    void Share.share({ message: messageFor(dashboard, result.who, result.granted) })
      .then((res) => {
        if (res.action === Share.sharedAction) noteClientLinkShared();
      })
      .catch(() => {});

  };
  const close = () => (router.canGoBack() ? router.back() : router.replace("/dashboards"));
  const g = result?.granted;

  return (
    <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={{ flex: 1, backgroundColor: t.bg }}>
      <Stack.Screen options={{ headerShown: false }} />
      <ScrollView contentContainerStyle={[L.content, { paddingTop: Platform.OS === "ios" ? 18 : L.top, paddingBottom: L.bottom, gap: 14 }]} keyboardShouldPersistTaps="handled">
        <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
          <View style={{ flex: 1 }}>
            <Text accessibilityRole="header" style={{ color: t.fg, ...typo.title }} numberOfLines={1}>
              Compartilhar
            </Text>
            <Text style={{ color: t.fg2, fontSize: 13.5, lineHeight: 19 }} numberOfLines={1}>
              {dashboard}
            </Text>
          </View>
          <IconButton label="Fechar" onPress={close}>
            <IconClose color={t.fg} size={18} />
          </IconButton>
        </View>

        {g && result ? (
          <Fade style={{ gap: 14 }}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
              <View style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: t.goodSoft, alignItems: "center", justifyContent: "center" }}>
                <IconCheck color={t.good} size={22} strokeWidth={2.4} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={{ color: t.fg, ...typo.heading, fontSize: 17 }}>Acesso criado para {result.who}</Text>
                <Text style={{ color: t.fg2, fontSize: 13, lineHeight: 18 }}>{g.login ? "Pelo app e pelo navegador" : "Pelo navegador e pelo app, com a conta dela"}</Text>
              </View>
            </View>

            <Card padded={false} style={{ gap: 0, overflow: "hidden" }}>
              {g.login ? (
                <>
                  <Secret label="E-mail de acesso" value={g.login.email} icon={<IconMail color={t.fg2} size={18} />} />
                  <Divider inset={62} />
                  {g.login.password ? <Secret label="Senha provisória" value={g.login.password} icon={<IconKey color={t.accent} size={18} />} mono /> : <Secret label="Senha" value="A que a pessoa já usa" icon={<IconKey color={t.fg2} size={18} />} />}
                  <Divider inset={62} />
                </>
              ) : null}
              <Secret label="Link do navegador" value={g.url} icon={<IconLink color={t.fg2} size={18} />} />
            </Card>

            <Notice tone="info" text={g.login?.password ? "A senha e o link aparecem só agora. Envie antes de fechar esta tela." : "O link aparece só agora. Envie antes de fechar esta tela."} />

            {g.login ? (
              <Card style={{ gap: 10 }}>
                <Text style={{ color: t.fg, ...typo.heading }}>Como {result.who.split(" ")[0]} entra</Text>
                <Step n={1} text="Baixa o app Vyzualize na loja de aplicativos do celular." />
                <Step n={2} text={g.login.password ? "Entra com o e-mail e a senha provisória." : "Entra com o e-mail e a senha que já usa. O dashboard já está lá."} />
                {g.login.password ? <Step n={3} text="Cria a senha dela (a provisória vale por 7 dias) e vê só este dashboard, com os destaques dele." /> : null}
              </Card>
            ) : (
              <Card style={{ gap: 10 }}>
                <Text style={{ color: t.fg, ...typo.heading }}>Como {result.who.split(" ")[0]} entra</Text>
                <Step n={1} text="Abre o link da mensagem. No navegador, o dashboard já aparece." />
                <Step n={2} text="Para ver no app, entra com a conta dela: Apple, Google ou e-mail. Ninguém precisa criar senha por ela." />
                <Step n={3} text="Baixa o app Vyzualize, entra com a mesma conta e vê só este dashboard, com os destaques dele." />
              </Card>
            )}

            <Button label={`Enviar para ${result.who.split(" ")[0]}`} icon={<IconShare color={t.accentFg} size={19} />} onPress={send} />
            <Button tone="secondary" size="md" label="Compartilhar com outra pessoa" onPress={() => setResult(null)} />
          </Fade>
        ) : canShare ? (
          <Enter style={{ gap: 14 }}>
            <Card style={{ gap: 14 }}>
              <Field label="Para quem é" value={name} onChangeText={setName} placeholder="Maria, do financeiro" autoCapitalize="words" returnKeyType="next" maxLength={80} />
              <View style={{ gap: 6 }}>
                <Field label="E-mail da pessoa (opcional)" value={email} onChangeText={setEmail} placeholder="maria@empresa.com.br" autoCapitalize="none" autoComplete="email" keyboardType="email-address" returnKeyType="done" maxLength={254} onSubmitEditing={submit} />
                <View style={{ flexDirection: "row", gap: 8, alignItems: "flex-start" }}>
                  <IconPhone color={t.fg3} size={15} />
                  <Text style={{ color: t.fg2, fontSize: 12.5, lineHeight: 17, flex: 1 }}>Sem e-mail, a pessoa entra no app com a conta dela (Apple, Google ou e-mail) pelo link. Com o e-mail, o login dela já sai pronto, com senha provisória.</Text>
                </View>
              </View>
            </Card>
            <Card padded={false} style={{ gap: 0, overflow: "hidden" }}>
              <ToggleRow label="Ocultar o investimento" caption="A pessoa vê os resultados, sem os valores de verba" value={hideSpend} onChange={setHideSpend} />
            </Card>
            <Notice text={error} />
            <Button label={email.trim() ? "Gerar acesso ao app" : "Gerar link"} busy={busy} onPress={submit} />
            <Text style={{ color: t.fg3, fontSize: 12.5, lineHeight: 17, textAlign: "center" }}>Não ocupa usuário do seu plano. A pessoa vê só este dashboard.</Text>
          </Enter>
        ) : (
          <Notice tone="info" text="Seu acesso é só de leitura ou o plano da organização não está ativo: não dá para compartilhar por aqui." />
        )}

        <Notice text={access.error} onRetry={access.error ? access.reload : undefined} />
        {access.loading ? <SkeletonCard lines={1} height={72} /> : null}
        {access.data && access.data.people.some((p) => p.state !== "revoked") ? (
          <View style={{ gap: 10 }}>
            <SectionHeader title="Quem já tem acesso" caption="Toque para ver o uso ou tirar o acesso" />
            <PeopleList people={access.data.people} onChanged={changed} />
          </View>
        ) : null}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
