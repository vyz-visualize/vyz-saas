// A abertura nativa só sai quando a primeira tela do app já está desenhada
// (entrar, o logo de carregando ou a área logada). Sair antes deixa um
// instante de tela vazia entre o logo nativo e o do app.

import * as SplashScreen from "expo-splash-screen";

SplashScreen.preventAutoHideAsync();

let hidden = false;

/** Tira a abertura nativa. Pode ser chamada por qualquer tela; só a primeira chamada vale. */
export function hideSplash() {
  if (hidden) return;
  hidden = true;
  SplashScreen.hide();
}
