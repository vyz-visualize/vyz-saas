// A porta do VYZ no Início: uma barra que convida a perguntar, com exemplos de
// pergunta girando. Tocar abre a conversa. Junto com o botão do meio da barra
// de abas, deixa claro que dá para conversar com o VYZ de qualquer lugar.

import { LinearGradient } from "expo-linear-gradient";
import { router } from "expo-router";
import { StyleSheet, Text, View } from "react-native";
import Svg, { Polygon } from "react-native-svg";
import { IconSend } from "./icons";
import { tap } from "./kit";
import { PressScale, Rotating } from "./motion";
import { elevation, radius, useTheme } from "./theme";

const V_MARK = ["0,0 3.8,0 4.769,4.2 1.344,4.2", "10,0 6.2,0 5.231,4.2 8.656,4.2", "1.696,5.3 8.304,5.3 6.8,10 3.2,10"];

export const ASK_EXAMPLES = ["Quanto investi esse mês?", "Qual cliente teve o melhor ROAS?", "Quantas vendas esse mês?", "Qual cliente teve o melhor CPA?"];

export function AskBar({ examples = ASK_EXAMPLES }: { examples?: string[] }) {
  const t = useTheme();
  return (
    <PressScale
      label="Perguntar ao VYZ"
      onPress={() => {
        tap();
        router.push("/vyz");
      }}
      style={{ flexDirection: "row", alignItems: "center", gap: 12, minHeight: 64, borderRadius: radius.pill, paddingLeft: 9, paddingRight: 9, backgroundColor: t.surface, borderWidth: StyleSheet.hairlineWidth * 2, borderColor: t.scheme === "dark" ? "rgba(181,196,119,0.34)" : "rgba(75,83,32,0.26)", ...elevation(t, 2) }}
    >
      <LinearGradient colors={t.scheme === "dark" ? ["#D2DF98", "#93A552"] : ["#66712F", "#353B15"]} start={{ x: 0.1, y: 0 }} end={{ x: 0.9, y: 1 }} style={{ width: 46, height: 46, borderRadius: 23, alignItems: "center", justifyContent: "center" }}>
        <Svg width={18} height={18} viewBox="0 0 10 10">
          {V_MARK.map((p) => (
            <Polygon key={p} points={p} fill={t.accentFg} />
          ))}
        </Svg>
      </LinearGradient>
      <View style={{ flex: 1, gap: 1 }}>
        <Text style={{ color: t.accent, fontSize: 11.5, lineHeight: 15, fontWeight: "700", letterSpacing: 0.5, textTransform: "uppercase" }}>Pergunte ao VYZ</Text>
        <Rotating items={examples} every={3600} style={{ color: t.fg, fontSize: 15.5, lineHeight: 21, fontWeight: "600" }} />
      </View>
      <View style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: t.accentSoft, alignItems: "center", justifyContent: "center" }}>
        <IconSend color={t.accent} size={18} />
      </View>
    </PressScale>
  );
}
