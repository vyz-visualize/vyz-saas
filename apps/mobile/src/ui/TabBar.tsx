// Barra de abas flutuante: uma pílula de vidro acima do indicador de início,
// com a marca da aba ativa deslizando de uma para a outra e, no meio, o botão
// do VYZ (o assistente fica sempre a um toque, em qualquer aba). Na visão de
// cliente não há assistente: a barra fica só com as abas.
// No iOS com Liquid Glass (iOS 26+) o fundo é o vidro do sistema; nos demais,
// a superfície do tema. Some com o teclado aberto. As telas das abas deixam o
// espaço dela embaixo (useLayout().tabBarSpace).

import { GlassView, isGlassEffectAPIAvailable, isLiquidGlassAvailable } from "expo-glass-effect";
import { LinearGradient } from "expo-linear-gradient";
import { router } from "expo-router";
import type { BottomTabBarProps } from "expo-router/js-tabs";
import { useEffect, useState } from "react";
import { Platform, StyleSheet, Text, View } from "react-native";
import Animated, { useAnimatedStyle, useSharedValue, withSpring } from "react-native-reanimated";
import Svg, { Polygon } from "react-native-svg";
import { useWorkspace } from "@/lib/workspace";
import { tap, useKeyboardVisible } from "./kit";
import { TAB_BAR_HEIGHT, TAB_BAR_MAX, tabBarBottom } from "./layout";
import { Breathe, PressScale, SPRING } from "./motion";
import { elevation, useTheme } from "./theme";

// conferido uma vez: o vidro só existe no iOS 26+ (e algumas betas não têm a API)
const GLASS = Platform.OS === "ios" && isLiquidGlassAvailable() && isGlassEffectAPIAvailable();

const ORB = 58;
const PILL_W = 60;
const PILL_H = 34;
const PAD = 6;

// o "V" do logo (mesma construção do Wordmark)
const V_MARK = ["0,0 3.8,0 4.769,4.2 1.344,4.2", "10,0 6.2,0 5.231,4.2 8.656,4.2", "1.696,5.3 8.304,5.3 6.8,10 3.2,10"];

function Badge({ value }: { value: number | string }) {
  const t = useTheme();
  return (
    <View style={{ position: "absolute", top: -3, right: 6, minWidth: 17, height: 17, borderRadius: 9, paddingHorizontal: 4, backgroundColor: t.danger, alignItems: "center", justifyContent: "center", borderWidth: 2, borderColor: t.scheme === "dark" ? "#171915" : "#FFFFFF" }}>
      <Text style={{ color: "#FFFFFF", fontSize: 9.5, lineHeight: 12, fontWeight: "800" }}>{value}</Text>
    </View>
  );
}

export function TabBar({ state, descriptors, emitter, navigateToTab, insets }: BottomTabBarProps) {
  const t = useTheme();
  const keyboard = useKeyboardVisible();
  const [width, setWidth] = useState(0);
  const orb = useWorkspace().mode !== "client";
  const count = state.routes.length;
  // o VYZ ocupa a casa do meio
  const half = orb ? Math.ceil(count / 2) : count;
  const slots = count + (orb ? 1 : 0);
  const slotW = width > 0 ? (width - PAD * 2) / slots : 0;
  const slotOf = (index: number) => (index < half ? index : index + 1);
  const x = useSharedValue(0);
  const target = PAD + slotOf(state.index) * slotW + (slotW - PILL_W) / 2;
  useEffect(() => {
    if (slotW > 0) x.set(withSpring(target, SPRING));
  }, [target, slotW, x]);
  const pill = useAnimatedStyle(() => ({ transform: [{ translateX: x.get() }] }));

  if (keyboard) return null;
  const bottom = tabBarBottom(insets.bottom);
  const fade = t.scheme === "dark" ? "rgba(14,15,13,0)" : "rgba(242,243,238,0)";

  const item = (index: number) => {
    const route = state.routes[index];
    const { options } = descriptors[route.key];
    const focused = index === state.index;
    const label = options.title ?? route.name;
    const color = focused ? t.accent : t.fg3;
    const badge = options.tabBarBadge;
    return (
      <PressScale
        key={route.key}
        role="tab"
        selected={focused}
        scale={0.9}
        label={Platform.OS === "ios" ? `${label}, aba ${index + 1} de ${count}` : label}
        onPress={() => {
          tap();
          const event = emitter.emit({ type: "tabPress", target: route.key, canPreventDefault: true });
          if (!focused && !event.defaultPrevented) navigateToTab(route.key);
        }}
        onLongPress={() => emitter.emit({ type: "tabLongPress", target: route.key })}
        style={{ flex: 1, alignItems: "center", justifyContent: "center", gap: 2 }}
      >
        <View style={{ width: PILL_W, height: PILL_H, alignItems: "center", justifyContent: "center" }}>
          {options.tabBarIcon?.({ focused, color, size: 23 }) ?? null}
          {badge !== undefined && badge !== null && badge !== 0 ? <Badge value={badge} /> : null}
        </View>
        <Text style={{ color: focused ? t.fg : t.fg3, fontSize: 10.5, lineHeight: 13, fontWeight: focused ? "700" : "500" }} numberOfLines={1}>
          {label}
        </Text>
      </PressScale>
    );
  };

  return (
    <View style={{ position: "absolute", left: 0, right: 0, bottom: 0, pointerEvents: "box-none" }}>
      {/* o conteúdo se desfaz no fundo antes de passar por baixo da barra */}
      <LinearGradient colors={[fade, t.bg]} locations={[0, 0.72]} style={{ position: "absolute", left: 0, right: 0, bottom: 0, height: bottom + TAB_BAR_HEIGHT + 40, pointerEvents: "none" }} />
      <View style={{ alignSelf: "center", width: "100%", maxWidth: TAB_BAR_MAX, paddingLeft: Math.max(14, insets.left), paddingRight: Math.max(14, insets.right), marginBottom: bottom }}>
        <View
          onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
          style={{ height: TAB_BAR_HEIGHT, borderRadius: TAB_BAR_HEIGHT / 2, borderWidth: StyleSheet.hairlineWidth * 2, borderColor: t.line, backgroundColor: GLASS ? "transparent" : t.tabBar, overflow: "hidden", ...elevation(t, 3) }}
        >
          {GLASS ? <GlassView glassEffectStyle="regular" colorScheme={t.scheme} style={StyleSheet.absoluteFill} /> : null}
          {slotW > 0 ? <Animated.View style={[{ position: "absolute", top: 7, left: 0, width: PILL_W, height: PILL_H, borderRadius: PILL_H / 2, backgroundColor: t.accentSoft }, pill]} /> : null}
          <View accessibilityRole="tablist" style={{ flex: 1, flexDirection: "row", paddingHorizontal: PAD }}>
            {state.routes.slice(0, half).map((_, i) => item(i))}
            {orb ? <View style={{ flex: 1 }} /> : null}
            {state.routes.slice(half).map((_, i) => item(half + i))}
          </View>
        </View>
        {/* o VYZ fica fora do recorte da barra: sobe um pouco acima dela */}
        <View style={{ position: "absolute", left: 0, right: 0, top: -12, alignItems: "center", pointerEvents: "box-none", display: orb ? "flex" : "none" }}>
          <View style={{ width: ORB, height: ORB, alignItems: "center", justifyContent: "center", transform: [{ translateX: slotW > 0 ? PAD + (half + 0.5) * slotW - width / 2 : 0 }] }}>
            <Breathe color={t.accent} size={ORB} />
            <PressScale
              label="Perguntar ao VYZ"
              scale={0.9}
              onPress={() => {
                tap();
                router.push("/vyz");
              }}
              style={{ width: ORB, height: ORB, borderRadius: ORB / 2, borderWidth: 3, borderColor: t.bg, overflow: "hidden", ...elevation(t, 3) }}
            >
              <LinearGradient colors={t.scheme === "dark" ? ["#D2DF98", "#93A552"] : ["#66712F", "#353B15"]} start={{ x: 0.1, y: 0 }} end={{ x: 0.9, y: 1 }} style={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
                <Svg width={22} height={22} viewBox="0 0 10 10">
                  {V_MARK.map((p) => (
                    <Polygon key={p} points={p} fill={t.accentFg} />
                  ))}
                </Svg>
              </LinearGradient>
            </PressScale>
          </View>
        </View>
      </View>
    </View>
  );
}
