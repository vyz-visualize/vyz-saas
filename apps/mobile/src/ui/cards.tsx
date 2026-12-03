// Cartões que se repetem nas telas: dashboard (com os números da semana, quem
// tem acesso e o atalho de compartilhar), cliente (com a situação de uso) e o
// número com rótulo. Todos entram em cascata e afundam no toque.

import { CLIENT_STATUS_LABEL, type ApiClient, type ApiClientStatus, type ApiPulse, type DashboardSummary } from "@vyz/shared";
import { router } from "expo-router";
import { StyleSheet, Text, View, type ViewStyle } from "react-native";
import { int, money, ratio } from "./format";
import { IconChart, IconChevron, IconShare, IconUsers } from "./icons";
import { BrandMark, IconButton, tap } from "./kit";
import { Enter, PressScale } from "./motion";
import { elevation, HIT, radius, type as typo, useTheme, type Theme } from "./theme";
import { ago, plural } from "./time";

export const PLATFORM_LABEL: Record<ApiPulse["platform"], string> = { meta: "Meta Ads", google: "Google Ads", import: "Dados importados" };

export const cardStyle = (t: Theme): ViewStyle => ({ borderRadius: radius.lg, borderWidth: StyleSheet.hairlineWidth * 2, borderColor: t.line, backgroundColor: t.surface, padding: 16, ...elevation(t, 1) });

/** Cor da situação de uso do cliente. */
export function statusColor(t: Theme, status: ApiClientStatus): { fg: string; bg: string } {
  if (status === "usando") return { fg: t.good, bg: t.goodSoft };
  if (status === "esfriando") return { fg: t.warn, bg: t.warnSoft };
  if (status === "parado") return { fg: t.danger, bg: t.dangerSoft };
  return { fg: t.fg2, bg: t.surface2 };
}

export function StatusChip({ status, align = "flex-start" }: { status: ApiClientStatus; align?: "flex-start" | "flex-end" | "center" }) {
  const t = useTheme();
  const c = statusColor(t, status);
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 6, alignSelf: align, borderRadius: radius.pill, paddingHorizontal: 9, paddingVertical: 3, backgroundColor: c.bg }}>
      <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: c.fg }} />
      <Text style={{ color: c.fg, fontSize: 11.5, fontWeight: "700" }} numberOfLines={1}>
        {CLIENT_STATUS_LABEL[status]}
      </Text>
    </View>
  );
}

/** Número com rótulo em caixa alta. */
export function Metric({ label, value, color, flex = 1 }: { label: string; value: string; color?: string; flex?: number }) {
  const t = useTheme();
  return (
    <View style={{ flex, gap: 2 }}>
      <Text style={{ color: t.fg3, ...typo.overline, fontSize: 10.5 }} numberOfLines={1}>
        {label}
      </Text>
      <Text style={{ color: color ?? t.fg, fontSize: 16, lineHeight: 21, fontWeight: "800", fontVariant: ["tabular-nums"] }} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75}>
        {value}
      </Text>
    </View>
  );
}

/** Os três números de um dashboard no período: resultado principal, investido e ROAS. */
export function pulseMetrics(p: Pick<ApiPulse, "currency" | "spend" | "value" | "conversions" | "roas">): { label: string; value: string }[] {
  const main = p.value > 0 ? { label: "Receita", value: money(p.value, p.currency) } : { label: "Resultados", value: int(p.conversions) };
  const out = [main];
  if (p.spend !== null) out.push({ label: "Investido", value: money(p.spend, p.currency) });
  if (p.value > 0 && p.roas !== null) out.push({ label: "ROAS", value: ratio(p.roas) });
  else if (p.value > 0) out.push({ label: "Vendas", value: int(p.conversions) });
  return out;
}

/** Quem vê o dashboard e quando abriu pela última vez. */
export function accessLine(d: Pick<DashboardSummary, "people" | "lastVisitAt">): string {
  if (d.people === 0) return "Ainda não compartilhado";
  const seen = ago(d.lastVisitAt);
  return `${plural(d.people, "pessoa com acesso", "pessoas com acesso")}${seen ? ` · visto ${seen}` : " · ninguém abriu ainda"}`;
}

export function DashboardCard({ item, pulse, onShare, index = 0, showClient = true }: { item: DashboardSummary; pulse?: ApiPulse; onShare?: () => void; index?: number; showClient?: boolean }) {
  const t = useTheme();
  const client = item.projectName || item.clientName;
  return (
    <Enter index={index}>
      <PressScale
        label={`Abrir ${item.name}`}
        onPress={() => {
          tap();
          router.push({ pathname: "/dashboards/[id]", params: { id: item.id } });
        }}
        style={[cardStyle(t), { gap: 14 }]}
      >
        <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
          <View style={{ width: 42, height: 42, borderRadius: radius.md, backgroundColor: t.accentSoft, alignItems: "center", justifyContent: "center" }}>
            <IconChart color={t.accent} size={20} />
          </View>
          <View style={{ flex: 1, gap: 1 }}>
            <Text style={{ color: t.fg, ...typo.heading, fontSize: 16.5 }} numberOfLines={1}>
              {item.name}
            </Text>
            <Text style={{ color: t.fg2, fontSize: 13, lineHeight: 18 }} numberOfLines={1}>
              {[showClient ? client : null, pulse ? PLATFORM_LABEL[pulse.platform] : null].filter(Boolean).join(" · ") || "Toque para abrir"}
            </Text>
          </View>
          {/* o lugar do botão de compartilhar, que fica por cima do cartão (fora da área tocável dele) */}
          {onShare ? <View style={{ width: HIT }} /> : <IconChevron color={t.fg3} size={18} />}
        </View>
        {pulse ? (
          <View style={{ flexDirection: "row", gap: 10 }}>
            {pulseMetrics(pulse).map((m) => (
              <Metric key={m.label} label={m.label} value={m.value} />
            ))}
          </View>
        ) : null}
        <View style={{ flexDirection: "row", alignItems: "center", gap: 7, paddingTop: 10, borderTopWidth: StyleSheet.hairlineWidth * 2, borderTopColor: t.line }}>
          <IconUsers color={item.people > 0 ? t.accent : t.fg3} size={15} />
          <Text style={{ color: item.people > 0 ? t.fg2 : t.fg3, fontSize: 12.5, lineHeight: 17, flex: 1 }} numberOfLines={1}>
            {accessLine(item)}
          </Text>
        </View>
      </PressScale>
      {onShare ? (
        <View style={{ position: "absolute", top: 15, right: 16 }}>
          <IconButton label={`Compartilhar ${item.name} com o cliente`} onPress={onShare}>
            <IconShare color={t.fg} size={18} />
          </IconButton>
        </View>
      ) : null}
    </Enter>
  );
}

export function ClientRow({ client, index = 0 }: { client: ApiClient; index?: number }) {
  const t = useTheme();
  const seen = ago(client.lastVisitAt);
  return (
    <Enter index={index}>
      <PressScale
        label={`${client.name}. ${CLIENT_STATUS_LABEL[client.status]}`}
        onPress={() => {
          tap();
          router.push({ pathname: "/clientes/[id]", params: { id: client.id } });
        }}
        style={[cardStyle(t), { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 14 }]}
      >
        <BrandMark name={client.name} logoUrl={client.logoUrl} color={client.color} size={46} />
        <View style={{ flex: 1, gap: 3 }}>
          <Text style={{ color: t.fg, ...typo.heading, fontSize: 16.5 }} numberOfLines={1}>
            {client.name}
          </Text>
          <Text style={{ color: t.fg2, fontSize: 13, lineHeight: 18 }} numberOfLines={1}>
            {plural(client.dashboards, "dashboard", "dashboards")} · {plural(client.people, "pessoa", "pessoas")}
          </Text>
        </View>
        <View style={{ alignItems: "flex-end", gap: 5 }}>
          <StatusChip status={client.status} align="flex-end" />
          <Text style={{ color: t.fg3, fontSize: 12, lineHeight: 16 }} numberOfLines={1}>
            {seen ? `Abriu ${seen}` : client.visits30 > 0 ? `${client.visits30} visitas` : " "}
          </Text>
        </View>
      </PressScale>
    </Enter>
  );
}
