// Dashboard no app com o mesmo visual escolhido no site (Vyz, Pulso, Areia, Noturno,
// Lavanda, Fachada, Astro), adaptado ao celular. O app pede à API o endereço da tela
// (com um código assinado de poucas horas) e abre a página dentro dele. A barra de cima
// e a faixa de baixo pegam a cor do fundo do visual, para parecer uma tela só.
//
// Ficam no app: voltar, Perguntar ao VYZ e Compartilhar (fora do modo cliente), e o
// registro da visita do cliente. Links para fora abrem no navegador do celular. Se a
// página não abrir, a pessoa pode ir para a versão simples (a tela nativa de antes).

import { StatusBar } from "expo-status-bar";
import { router, Stack, useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, Linking, Pressable, Text, View } from "react-native";
import { WebView, type WebViewMessageEvent, type WebViewNavigation } from "react-native-webview";
import type { WebViewHttpErrorEvent } from "react-native-webview/lib/WebViewTypes";
import { api } from "@/lib/api";
import { noteSummaryOpened } from "@/lib/store-review";
import { useClientVisit } from "@/lib/visit";
import { useWorkspace } from "@/lib/workspace";
import { IconBack, IconShare, IconSpark } from "@/ui/icons";
import { Button, tap } from "@/ui/kit";
import { useLayout } from "@/ui/layout";
import { radius, useTheme } from "@/ui/theme";

type ViewResponse = { url: string; name: string | null; expiresAt: string };
type PageState = { top: string; bottom: string; dark: boolean; expired: boolean };

// Lê a cor do fundo do visual no alto e embaixo da tela e avisa o app quando muda (o visual
// pode trocar de tema ou de página sem recarregar). Também avisa quando o código venceu e
// quando a página quebrou (a tela de erro do dashboard ou a padrão do Next), com o detalhe.
const WATCH = `(() => {
  const paint = (el) => {
    while (el) {
      const c = getComputedStyle(el).backgroundColor;
      const m = c && c.match(/[\\d.]+/g);
      if (m && (m.length < 4 || +m[3] > 0.6)) return [+m[0], +m[1], +m[2]];
      el = el.parentElement;
    }
    return [255, 255, 255];
  };
  const at = (y) => paint(document.elementFromPoint(1, y) || document.body);
  const css = (c) => "rgb(" + c.join(",") + ")";
  let last = "";
  const tick = () => {
    const top = at(1), bottom = at(innerHeight - 2);
    const dark = 0.2126 * top[0] + 0.7152 * top[1] + 0.0722 * top[2] < 140;
    const broke = document.querySelector("[data-app-error]");
    const failed = broke ? broke.getAttribute("data-app-error") || "erro" : document.getElementById("__next_error__") ? "erro na página" : "";
    const msg = JSON.stringify({ type: "state", top: css(top), bottom: css(bottom), dark, expired: !!document.querySelector("[data-app-expired]"), failed });
    if (msg !== last) { last = msg; window.ReactNativeWebView.postMessage(msg); }
  };
  tick();
  setInterval(tick, 1000);
})();
true;`;

function HeaderButton({ label, onPress, dark, children }: { label: string; onPress: () => void; dark: boolean; children: React.ReactNode }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={8}
      onPress={() => {
        tap();
        onPress();
      }}
      style={({ pressed }) => ({
        width: 38,
        height: 38,
        borderRadius: radius.pill,
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: dark ? "rgba(255,255,255,0.10)" : "rgba(0,0,0,0.06)",
        transform: [{ scale: pressed ? 0.92 : 1 }],
      })}
    >
      {children}
    </Pressable>
  );
}

export function DashboardWeb({ onFallback }: { onFallback: () => void }) {
  const t = useTheme();
  const { insets } = useLayout();
  const params = useLocalSearchParams<{ id: string; campanha?: string }>();
  const id = params.id;
  const { mode, shared } = useWorkspace();
  // quem recebeu este dashboard de um parceiro: sem compartilhar, sem VYZ, e a visita conta
  const guest = mode === "client" || shared.some((s) => s.dashboardId === id);
  useClientVisit(id, guest);

  const [view, setView] = useState<ViewResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [failure, setFailure] = useState("");
  const [ready, setReady] = useState(false);
  const [page, setPage] = useState<PageState>({ top: t.bg, bottom: t.bg, dark: t.scheme === "dark", expired: false });
  const renewing = useRef(false);

  const open = useCallback(async () => {
    setError(null);
    setFailure("");
    try {
      const r = await api<ViewResponse>(`/dashboards/${id}/view`, { method: "POST" });
      const url = params.campanha ? `${r.url}?campanha=${encodeURIComponent(params.campanha)}` : r.url;
      setView({ ...r, url });
    } catch (err) {
      setError((err as Error).message);
    } finally {
      renewing.current = false;
    }
  }, [id, params.campanha]);

  useEffect(() => {
    void open();
  }, [open]);

  // dashboard aberto com sucesso: momento de valor para a avaliação na loja
  useEffect(() => {
    if (ready && !error) noteSummaryOpened();
  }, [ready, error]);

  const origin = view ? new URL(view.url).origin : "";
  const onMessage = (e: WebViewMessageEvent): void => {
    let msg: { type?: string; failed?: string } & Partial<PageState>;
    try {
      msg = JSON.parse(e.nativeEvent.data);
    } catch {
      return;
    }
    if (msg.type !== "state") return;
    // a página quebrou: a tela nativa oferece tentar de novo e a versão simples, com o detalhe para o suporte
    if (msg.failed) {
      setFailure(msg.failed);
      setError("Este dashboard não abriu nesta tela. Tente de novo ou veja a versão simples.");
      return;
    }
    setPage({ top: msg.top ?? page.top, bottom: msg.bottom ?? page.bottom, dark: !!msg.dark, expired: !!msg.expired });
    // código vencido (tela aberta por horas): pede outro e recarrega, sem a pessoa fazer nada
    if (msg.expired && !renewing.current) {
      renewing.current = true;
      setReady(false);
      void open();
    }
  };

  // dentro do dashboard tudo navega na própria tela; o resto (site, criativo na Meta) abre no navegador
  const allow = (req: WebViewNavigation & { isTopFrame?: boolean }): boolean => {
    if (req.isTopFrame === false) return true;
    const url = req.url;
    if (/^(about|data|blob):/.test(url)) return true;
    if (origin && url.startsWith(`${origin}/app/d/`)) return true;
    if (/^https?:|^mailto:|^tel:/.test(url)) void Linking.openURL(url).catch(() => {});
    return false;
  };

  const onHttpError = (e: WebViewHttpErrorEvent): void => {
    if (e.nativeEvent.statusCode >= 500) setError("O dashboard não respondeu agora. Tente de novo em instantes.");
  };

  const fg = page.dark ? "#F5F5F4" : "#1C1917";
  const askVyz = () => router.push({ pathname: "/vyz", params: { dashboardId: id, nome: view?.name ?? "", q: "Quanto investi esse mês?" } });
  const share = () => router.push({ pathname: "/compartilhar", params: { id, nome: view?.name ?? "" } });

  return (
    <View style={{ flex: 1, backgroundColor: page.bottom }}>
      <Stack.Screen options={{ headerShown: false }} />
      <StatusBar style={page.dark ? "light" : "dark"} />
      <View style={{ paddingTop: insets.top + 4, paddingBottom: 6, paddingHorizontal: 14, backgroundColor: page.top, flexDirection: "row", alignItems: "center", gap: 10 }}>
        <HeaderButton label="Voltar" dark={page.dark} onPress={() => (router.canGoBack() ? router.back() : router.replace("/"))}>
          <IconBack color={fg} size={20} />
        </HeaderButton>
        <View style={{ flex: 1 }} />
        {!guest && (
          <>
            <HeaderButton label="Perguntar ao VYZ sobre este dashboard" dark={page.dark} onPress={askVyz}>
              <IconSpark color={fg} size={19} />
            </HeaderButton>
            <HeaderButton label="Compartilhar com o cliente" dark={page.dark} onPress={share}>
              <IconShare color={fg} size={18} />
            </HeaderButton>
          </>
        )}
      </View>

      <View style={{ flex: 1, backgroundColor: page.top }}>
        {view && !error ? (
          <WebView
            key={view.url}
            source={{ uri: view.url }}
            style={{ flex: 1, backgroundColor: page.top }}
            containerStyle={{ backgroundColor: page.top }}
            originWhitelist={["https://*", "http://*", "about:*", "data:*", "blob:*"]}
            onShouldStartLoadWithRequest={allow}
            setSupportMultipleWindows={false}
            injectedJavaScript={WATCH}
            onMessage={onMessage}
            onLoadEnd={() => setReady(true)}
            onError={() => setError("Não foi possível abrir o dashboard. Confira a conexão e tente de novo.")}
            onHttpError={onHttpError}
            pullToRefreshEnabled
            allowsBackForwardNavigationGestures={false}
            allowsInlineMediaPlayback
            automaticallyAdjustContentInsets={false}
            contentInsetAdjustmentBehavior="never"
            overScrollMode="never"
            textZoom={100}
            applicationNameForUserAgent="VyzApp/1"
          />
        ) : null}

        {!ready && !error ? (
          <View style={{ position: "absolute", inset: 0, alignItems: "center", justifyContent: "center", backgroundColor: page.top }}>
            <ActivityIndicator color={page.dark ? "#F5F5F4" : t.accent} />
          </View>
        ) : null}

        {error ? (
          <View style={{ position: "absolute", inset: 0, alignItems: "center", justifyContent: "center", padding: 28, gap: 14, backgroundColor: t.bg }}>
            <Text style={{ color: t.fg, fontSize: 17, fontWeight: "700", textAlign: "center" }}>Não deu para abrir o dashboard</Text>
            <Text style={{ color: t.fg2, fontSize: 14, lineHeight: 20, textAlign: "center" }}>{error}</Text>
            {failure ? (
              <Text selectable style={{ color: t.fg2, opacity: 0.7, fontSize: 11, lineHeight: 15, textAlign: "center" }}>
                {failure}
              </Text>
            ) : null}
            <View style={{ gap: 10, alignSelf: "stretch" }}>
              <Button
                label="Tentar de novo"
                onPress={() => {
                  setReady(false);
                  void open();
                }}
              />
              <Button label="Ver a versão simples" tone="secondary" onPress={onFallback} />
            </View>
          </View>
        ) : null}
      </View>
      <View style={{ height: insets.bottom, backgroundColor: page.bottom }} />
    </View>
  );
}
