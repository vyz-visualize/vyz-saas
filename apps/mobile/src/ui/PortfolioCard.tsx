// O cartão de abertura do Início: a soma dos dashboards no período, com o
// número principal contando até o valor. No parceiro é a carteira inteira; no
// cliente, o que foi compartilhado com ele (na cor de quem compartilhou, quando
// a cor aguenta texto claro por cima).

import type { ApiPulse } from "@vyz/shared";
import { LinearGradient } from "expo-linear-gradient";
import { Text, View } from "react-native";
import { int, money, pct, ratio } from "./format";
import { CountUp, Fade } from "./motion";
import { radius, type as typo, useTheme, type Theme } from "./theme";

export type Portfolio = { currency: string; spend: number | null; value: number; conversions: number; roas: number | null; delta: number | null };

/** Soma os dashboards (os da moeda mais comum, para não misturar moedas). */
export function portfolioOf(pulse: ApiPulse[]): Portfolio | null {
  if (pulse.length === 0) return null;
  const count = new Map<string, number>();
  for (const p of pulse) count.set(p.currency, (count.get(p.currency) ?? 0) + 1);
  const currency = [...count.entries()].sort((a, b) => b[1] - a[1])[0][0];
  const list = pulse.filter((p) => p.currency === currency);
  const sum = (f: (p: ApiPulse) => number) => list.reduce((a, p) => a + f(p), 0);
  const spend = list.some((p) => p.spend !== null) ? sum((p) => p.spend ?? 0) : null;
  const value = sum((p) => p.value);
  const conversions = sum((p) => p.conversions);
  const previous = sum((p) => p.previousConversions ?? 0);
  return { currency, spend, value, conversions, roas: spend && value > 0 ? value / spend : null, delta: previous > 0 ? (conversions - previous) / previous : null };
}

const channel = (hex: string, i: number) => parseInt(hex.slice(1 + i * 2, 3 + i * 2), 16);
const darken = (hex: string, by: number) => `rgb(${[0, 1, 2].map((i) => Math.round(channel(hex, i) * (1 - by))).join(",")})`;

/** Faixa na cor da marca de quem compartilhou; cor clara demais cai no oliva do VYZ. */
function heroColors(t: Theme, brand?: string | null): [string, string] {
  if (!brand || !/^#[0-9a-fA-F]{6}$/.test(brand)) return [t.heroFrom, t.heroTo];
  const lum = (0.2126 * channel(brand, 0) + 0.7152 * channel(brand, 1) + 0.0722 * channel(brand, 2)) / 255;
  return lum > 0.55 ? [t.heroFrom, t.heroTo] : [darken(brand, 0.12), darken(brand, 0.58)];
}

function Stat({ label, value }: { label: string; value: string }) {
  const t = useTheme();
  return (
    <View style={{ flex: 1, gap: 2 }}>
      <Text style={{ color: t.heroFg2, ...typo.overline, fontSize: 10.5 }} numberOfLines={1}>
        {label}
      </Text>
      <Text style={{ color: t.heroFg, fontSize: 17, lineHeight: 22, fontWeight: "800", fontVariant: ["tabular-nums"] }} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75}>
        {value}
      </Text>
    </View>
  );
}

export function PortfolioCard({ title, pulse, loading, footer, brandColor }: { title: string; pulse: ApiPulse[] | undefined; loading: boolean; footer?: string; brandColor?: string | null }) {
  const t = useTheme();
  const p = pulse ? portfolioOf(pulse) : null;
  const revenue = !!p && p.value > 0;
  const stats = !p
    ? []
    : [
        ...(p.spend !== null ? [{ label: "Investido", value: money(p.spend, p.currency) }] : []),
        ...(revenue ? [{ label: "Vendas", value: int(p.conversions) }] : []),
        ...(revenue && p.roas !== null ? [{ label: "ROAS", value: ratio(p.roas) }] : []),
        ...(!revenue && p.spend !== null && p.conversions > 0 ? [{ label: "Custo por resultado", value: money(p.spend / p.conversions, p.currency) }] : []),
      ];
  return (
    <LinearGradient colors={heroColors(t, brandColor)} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ borderRadius: radius.xl, padding: 18, gap: 14, minHeight: 172 }}>
      {/* o título tem a linha só para ele (e quebra em duas com letra grande): o selo da variação fica na linha do rótulo */}
      <Text style={{ color: t.heroFg2, ...typo.overline }} numberOfLines={2}>
        {title}
      </Text>
      {p ? (
        <Fade style={{ gap: 14 }}>
          <View style={{ gap: 2 }}>
            <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", columnGap: 10, rowGap: 4 }}>
              <Text style={{ color: t.heroFg2, fontSize: 13.5, lineHeight: 18 }}>{revenue ? "Receita" : "Resultados"}</Text>
              {p.delta != null ? (
                <View style={{ borderRadius: radius.pill, paddingHorizontal: 9, paddingVertical: 3, backgroundColor: t.heroLine }}>
                  <Text style={{ color: t.heroFg, fontSize: 12, fontWeight: "700", fontVariant: ["tabular-nums"] }}>
                    {p.delta > 0 ? "▲" : p.delta < 0 ? "▼" : "•"} {pct(Math.abs(p.delta))} em {revenue ? "vendas" : "resultados"}
                  </Text>
                </View>
              ) : null}
            </View>
            <CountUp value={revenue ? p.value : p.conversions} format={(v) => (revenue ? money(v, p.currency) : int(v === null ? null : Math.round(v)))} style={{ color: t.heroFg, ...typo.hero }} />
          </View>
          {stats.length > 0 ? (
            <View style={{ flexDirection: "row", gap: 12 }}>
              {stats.map((s) => (
                <Stat key={s.label} label={s.label} value={s.value} />
              ))}
            </View>
          ) : null}
        </Fade>
      ) : loading ? (
        <View style={{ gap: 10 }}>
          <View style={{ height: 14, width: "30%", borderRadius: 7, backgroundColor: t.heroLine }} />
          <View style={{ height: 38, width: "62%", borderRadius: 10, backgroundColor: t.heroLine }} />
          <View style={{ height: 18, width: "84%", borderRadius: 8, backgroundColor: t.heroLine }} />
        </View>
      ) : (
        <Text style={{ color: t.heroFg2, fontSize: 14.5, lineHeight: 21 }}>Os números aparecem aqui assim que as contas tiverem movimento no período.</Text>
      )}
      {footer ? (
        <>
          <View style={{ height: 1, backgroundColor: t.heroLine }} />
          <Text style={{ color: t.heroFg2, fontSize: 13, lineHeight: 18 }} numberOfLines={2}>
            {footer}
          </Text>
        </>
      ) : null}
    </LinearGradient>
  );
}
