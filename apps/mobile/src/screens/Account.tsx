// Conta: perfil, organização (trocar), notificações, plano, créditos,
// documentos, sair e excluir a conta. No parceiro abre pelo avatar do Início;
// no cliente de um parceiro é uma aba, sem plano nem créditos (ele não
// contrata nada): mostra de quem vieram os dashboards.

import Constants from "expo-constants";
import { router } from "expo-router";
import { useEffect, useState } from "react";
import { Alert, Linking, Platform, ScrollView, Text, View } from "react-native";
import type { PurchasesPackage } from "react-native-purchases";
import { useAuth } from "@/lib/auth";
import { ENV } from "@/lib/env";
import { buy, creditPackages } from "@/lib/purchases";
import { useWorkspace } from "@/lib/workspace";
import { IconBell, IconCoins, IconDoc, IconLogout, IconMail, IconShield, IconTrash } from "@/ui/icons";
import { Avatar, BrandMark, Button, Card, Divider, ListRow, NavHeader, Notice, ScreenHeader, SectionHeader } from "@/ui/kit";
import { useLayout } from "@/ui/layout";
import { Enter } from "@/ui/motion";
import { PlanCard } from "@/ui/PlanCard";
import { radius, useTheme } from "@/ui/theme";
import { plural } from "@/ui/time";
import { ROLE_LABEL, WorkspaceSheet } from "@/ui/WorkspaceSheet";

export function Account({ tab }: { tab?: boolean }) {
  const t = useTheme();
  const L = useLayout();
  const auth = useAuth();
  const { me, workspace, mode, shared, refresh } = useWorkspace();
  const client = mode === "client";
  const [packages, setPackages] = useState<PurchasesPackage[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [picker, setPicker] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  useEffect(() => {
    if (client) return;
    creditPackages().then(setPackages).catch(() => setPackages([]));
  }, [client]);

  const purchase = async (pkg: PurchasesPackage) => {
    setBusy(pkg.identifier);
    setMessage(null);
    try {
      if (await buy(pkg)) {
        setMessage("Compra concluída. Os créditos aparecem em instantes.");
        setTimeout(refresh, 3000);
      }
    } catch {
      setMessage("A compra não foi concluída. Tente de novo.");
    } finally {
      setBusy(null);
    }
  };

  const remove = async () => {
    setBusy("delete");
    const err = await auth.deleteAccount();
    setBusy(null);
    if (err) setMessage(err);
  };
  const askDelete = () => {
    // na web o Alert não abre: o botão pede o segundo toque
    if (Platform.OS === "web") return confirmDelete ? void remove() : setConfirmDelete(true);
    Alert.alert("Excluir conta", "Sua conta e seus dados de acesso serão apagados. Isso não pode ser desfeito.", [
      { text: "Cancelar", style: "cancel" },
      { text: "Excluir", style: "destructive", onPress: () => void remove() },
    ]);
  };

  const name = me?.user.fullName || "Sua conta";
  const many = (me?.workspaces.length ?? 0) > 1;
  // quem compartilhou com este login (um por parceiro)
  const partners = [...new Map(shared.map((s) => [s.sharedBy, s])).values()];

  return (
    <ScrollView style={{ flex: 1, backgroundColor: t.bg }} contentContainerStyle={[L.content, { paddingTop: L.top, paddingBottom: tab ? L.tabBarSpace : L.bottom, gap: 14 }]}>
      <WorkspaceSheet open={picker} onClose={() => setPicker(false)} />
      {tab ? <ScreenHeader title="Conta" /> : <NavHeader title="Conta" large onBack={() => (router.canGoBack() ? router.back() : router.replace("/"))} />}

      <Enter>
        <Card padded={false} style={{ gap: 0, overflow: "hidden" }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 14, padding: 16 }}>
            <Avatar name={name} size={56} />
            <View style={{ flex: 1, gap: 1 }}>
              <Text style={{ color: t.fg, fontSize: 18, lineHeight: 23, fontWeight: "800", letterSpacing: -0.3 }} numberOfLines={1}>
                {name}
              </Text>
              <Text style={{ color: t.fg2, fontSize: 13.5, lineHeight: 19 }} numberOfLines={1}>
                {me?.user.email}
              </Text>
            </View>
          </View>
          {workspace ? (
            <>
              <Divider />
              <ListRow
                label={workspace.name}
                caption={many ? `${ROLE_LABEL[workspace.role]} · toque para trocar de organização` : `Organização · ${ROLE_LABEL[workspace.role]}`}
                icon={<BrandMark name={workspace.name} logoUrl={workspace.brand.logoUrl} color={workspace.brand.color} size={36} />}
                onPress={many ? () => setPicker(true) : undefined}
              />
            </>
          ) : null}
        </Card>
      </Enter>

      {partners.length > 0 ? (
        <>
          <SectionHeader title="Compartilhado com você" caption="Quem liberou dashboards para este login" />
          <Card padded={false} style={{ gap: 0, overflow: "hidden" }}>
            {partners.map((p, i) => (
              <View key={p.sharedBy}>
                {i > 0 ? <Divider inset={62} /> : null}
                <ListRow label={p.sharedBy} caption={plural(shared.filter((s) => s.sharedBy === p.sharedBy).length, "dashboard", "dashboards")} icon={<BrandMark name={p.sharedBy} logoUrl={p.brand.logoUrl} color={p.brand.color} size={36} />} />
              </View>
            ))}
          </Card>
        </>
      ) : null}

      {/* plano logo depois do perfil: a revisão da Apple precisa achar as assinaturas */}
      {!client && workspace ? (
        <>
          <SectionHeader title="Plano" caption={Platform.OS === "ios" ? "Assinatura pela App Store" : Platform.OS === "android" ? "Assinatura pelo Google Play" : "Assinatura pela loja do celular"} />
          <PlanCard key={workspace.id} workspace={workspace} onChanged={() => setTimeout(refresh, 1500)} />
        </>
      ) : null}

      <SectionHeader title="Preferências" />
      <Card padded={false} style={{ gap: 0, overflow: "hidden" }}>
        <ListRow label="Notificações" caption="Escolha o que chega, quando e de quais dashboards" icon={<IconBell color={t.fg2} size={18} />} onPress={() => router.push("/notificacoes")} />
      </Card>
      <Notice text={message} tone="info" />

      {!client && packages.length > 0 ? (
        <>
          <SectionHeader title="Créditos" />
          <Card style={{ gap: 12 }}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
              <View style={{ width: 40, height: 40, borderRadius: radius.md, backgroundColor: t.accentSoft, alignItems: "center", justifyContent: "center" }}>
                <IconCoins color={t.accent} size={20} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={{ color: t.fg2, fontSize: 13, lineHeight: 18 }}>Créditos</Text>
                <Text style={{ color: t.fg, fontSize: 28, lineHeight: 33, fontWeight: "800", letterSpacing: -0.6, fontVariant: ["tabular-nums"] }}>{me?.credits ?? 0}</Text>
              </View>
            </View>
            {packages.map((p) => (
              <Button key={p.identifier} size="md" tone="secondary" label={`${p.product.title} · ${p.product.priceString}`} busy={busy === p.identifier} onPress={() => purchase(p)} />
            ))}
          </Card>
        </>
      ) : null}

      <SectionHeader title="Ajuda e documentos" />
      <Card padded={false} style={{ gap: 0, overflow: "hidden" }}>
        <ListRow label="Termos de Uso" icon={<IconDoc color={t.fg2} size={18} />} onPress={() => void Linking.openURL(`${ENV.apiUrl}/termos`)} />
        <Divider inset={62} />
        <ListRow label="Política de Privacidade" icon={<IconShield color={t.fg2} size={18} />} onPress={() => void Linking.openURL(`${ENV.apiUrl}/privacidade`)} />
        <Divider inset={62} />
        <ListRow label="Falar com o suporte" icon={<IconMail color={t.fg2} size={18} />} onPress={() => void Linking.openURL("mailto:suporte@vyzualize.com.br")} />
      </Card>

      <View style={{ gap: 10, marginTop: 6 }}>
        <Button size="md" tone="secondary" label="Sair" icon={<IconLogout color={t.fg} size={18} />} onPress={() => void auth.signOut()} />
        <Button size="md" tone="danger" label={confirmDelete ? "Confirmar: excluir a conta" : "Excluir conta"} icon={<IconTrash color={t.danger} size={18} />} busy={busy === "delete"} onPress={askDelete} />
      </View>
      <Text style={{ color: t.fg3, fontSize: 12, lineHeight: 16, textAlign: "center", marginTop: 4 }}>VYZ {Constants.expoConfig?.version} · VYZ Intelligence</Text>
    </ScrollView>
  );
}
