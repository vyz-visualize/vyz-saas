// Movimento do app (Reanimated): entrada em cascata, toque com mola, número
// que conta, anel que respira e texto que troca sozinho. Tudo curto e com
// mola: o movimento mostra de onde a coisa veio, sem fazer a pessoa esperar.
// Com "reduzir movimento" ligado no aparelho, o Reanimated já corta as entradas.

import { useEffect, useState, type ReactNode } from "react";
import { Pressable, Text, type StyleProp, type TextStyle, type ViewStyle } from "react-native";
import Animated, { Easing, FadeIn, FadeInDown, LinearTransition, useAnimatedStyle, useSharedValue, withDelay, withRepeat, withSequence, withSpring, withTiming } from "react-native-reanimated";

export const SPRING = { damping: 18, stiffness: 240, mass: 0.8 } as const;
export const SPRING_SOFT = { damping: 20, stiffness: 170, mass: 0.9 } as const;

/** Passo da cascata entre itens de uma lista (ms). */
const STAGGER = 45;

/** Entrada de um bloco: sobe 12 pt e aparece. `index` atrasa em cascata (para nos 8 primeiros). */
export function Enter({ children, index = 0, style, layout }: { children: ReactNode; index?: number; style?: StyleProp<ViewStyle>; layout?: boolean }) {
  return (
    <Animated.View
      entering={FadeInDown.delay(Math.min(index, 8) * STAGGER)
        .springify()
        .damping(SPRING_SOFT.damping)
        .stiffness(SPRING_SOFT.stiffness)
        .mass(SPRING_SOFT.mass)}
      layout={layout ? LinearTransition.springify().damping(22).stiffness(220) : undefined}
      style={style}
    >
      {children}
    </Animated.View>
  );
}

/** Só aparece (sem deslocar): troca de conteúdo dentro de um cartão. */
export function Fade({ children, style, delay = 0 }: { children: ReactNode; style?: StyleProp<ViewStyle>; delay?: number }) {
  return (
    <Animated.View entering={FadeIn.delay(delay).duration(220)} style={style}>
      {children}
    </Animated.View>
  );
}

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

/** Área tocável que afunda com mola (cartões, botões da barra). */
export function PressScale({
  children,
  onPress,
  onLongPress,
  style,
  label,
  scale = 0.97,
  disabled,
  selected,
  role = "button",
  hitSlop,
}: {
  children: ReactNode;
  onPress: () => void;
  onLongPress?: () => void;
  style?: StyleProp<ViewStyle>;
  label?: string;
  scale?: number;
  disabled?: boolean;
  selected?: boolean;
  role?: "button" | "tab";
  hitSlop?: number;
}) {
  const pressed = useSharedValue(0);
  const anim = useAnimatedStyle(() => ({ transform: [{ scale: 1 - (1 - scale) * pressed.get() }], opacity: 1 - 0.12 * pressed.get() }));
  return (
    <AnimatedPressable
      accessibilityRole={role}
      accessibilityLabel={label}
      accessibilityState={{ disabled: !!disabled, selected: selected === undefined ? undefined : selected }}
      disabled={disabled}
      hitSlop={hitSlop}
      onPress={onPress}
      onLongPress={onLongPress}
      onPressIn={() => pressed.set(withSpring(1, SPRING))}
      onPressOut={() => pressed.set(withSpring(0, SPRING))}
      style={[style, anim]}
    >
      {children}
    </AnimatedPressable>
  );
}

/** Número que conta até o valor (uma vez por mudança). `format` escreve o número. */
export function CountUp({ value, format, style, duration = 650 }: { value: number | null; format: (v: number | null) => string; style?: StyleProp<TextStyle>; duration?: number }) {
  const [shown, setShown] = useState<number | null>(value === null ? null : 0);
  useEffect(() => {
    if (value === null) return setShown(null);
    const from = 0;
    const start = Date.now();
    let frame = 0;
    const tick = () => {
      const p = Math.min(1, (Date.now() - start) / duration);
      // desacelera no fim
      const eased = 1 - Math.pow(1 - p, 3);
      setShown(from + (value - from) * eased);
      if (p < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [value, duration]);
  return (
    <Text style={style} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}>
      {format(shown)}
    </Text>
  );
}

/** Anel que respira em volta de um botão (o VYZ na barra): chama o olho sem piscar. */
export function Breathe({ color, size, radius }: { color: string; size: number; radius?: number }) {
  const v = useSharedValue(0);
  useEffect(() => {
    v.set(withRepeat(withSequence(withTiming(1, { duration: 1800, easing: Easing.out(Easing.quad) }), withDelay(900, withTiming(0, { duration: 0 }))), -1));
  }, [v]);
  const anim = useAnimatedStyle(() => ({ opacity: 0.5 * (1 - v.get()), transform: [{ scale: 1 + 0.45 * v.get() }] }));
  return <Animated.View pointerEvents="none" style={[{ position: "absolute", width: size, height: size, borderRadius: radius ?? size / 2, borderWidth: 2, borderColor: color }, anim]} />;
}

/** Pulso lento na opacidade (carregando, sem roda): começa cheio e só passa a pulsar depois de `delay`. */
export function Pulse({ children, delay = 500, style }: { children: ReactNode; delay?: number; style?: StyleProp<ViewStyle> }) {
  const v = useSharedValue(1);
  useEffect(() => {
    v.set(withDelay(delay, withRepeat(withSequence(withTiming(0.4, { duration: 900, easing: Easing.inOut(Easing.quad) }), withTiming(1, { duration: 900, easing: Easing.inOut(Easing.quad) })), -1)));
  }, [v, delay]);
  const anim = useAnimatedStyle(() => ({ opacity: v.get() }));
  return <Animated.View style={[style, anim]}>{children}</Animated.View>;
}

/** Texto que troca sozinho (sugestões de pergunta): some, troca, aparece. */
export function Rotating({ items, style, every = 3400 }: { items: string[]; style?: StyleProp<TextStyle>; every?: number }) {
  const [i, setI] = useState(0);
  const o = useSharedValue(1);
  const count = items.length;
  useEffect(() => {
    if (count < 2) return;
    const timer = setInterval(() => {
      o.set(withSequence(withTiming(0, { duration: 180 }), withTiming(1, { duration: 260 })));
      setTimeout(() => setI((n) => (n + 1) % count), 180);
    }, every);
    return () => clearInterval(timer);
  }, [count, every, o]);
  const anim = useAnimatedStyle(() => ({ opacity: o.get(), transform: [{ translateY: (1 - o.get()) * 6 }] }));
  return (
    <Animated.Text style={[style, anim]} numberOfLines={1}>
      {items[i % Math.max(count, 1)] ?? ""}
    </Animated.Text>
  );
}
