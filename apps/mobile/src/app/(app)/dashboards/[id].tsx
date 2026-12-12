// Dashboard: no celular, o mesmo visual escolhido no site (DashboardWeb), adaptado à tela.
// A versão simples (DashboardNative, a tela nativa) fica para o app na web e para quando a
// página não abre (sem conexão, servidor fora): a pessoa escolhe ir para ela.

import { useState } from "react";
import { Platform } from "react-native";
import { DashboardNative } from "@/screens/DashboardNative";
import { DashboardWeb } from "@/screens/DashboardWeb";

export default function DashboardScreen() {
  const [simple, setSimple] = useState(Platform.OS === "web");
  return simple ? <DashboardNative /> : <DashboardWeb onFallback={() => setSimple(true)} />;
}
