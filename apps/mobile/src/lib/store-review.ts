// Pede a avaliação nativa da loja só depois de um momento de valor: o resumo
// ou um dashboard aberto em 3 sessões distintas, ou o primeiro link enviado ao
// cliente. Respeita 90 dias entre pedidos e no máximo 2 por versão. Qualquer
// falha é engolida: a avaliação nunca derruba nem trava a tela.

import Constants from "expo-constants";
import * as StoreReview from "expo-store-review";
import { secureStorage } from "./secure-storage";
import {
  isReviewEligible,
  markReviewPrompted,
  normalizeReviewState,
  recordClientShare,
  recordSummarySession,
  type ReviewState,
} from "./store-review-rules";

const KEY = "vyz.storeReview.v1";
const sessionId = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;

let chain: Promise<void> = Promise.resolve();
let promptedThisLaunch = false;

function appVersion(): string {
  return Constants.expoConfig?.version || "0";
}

async function readState(): Promise<ReviewState> {
  const version = appVersion();
  try {
    const raw = await secureStorage.getItem(KEY);
    return normalizeReviewState(raw ? JSON.parse(raw) : null, version);
  } catch {
    return normalizeReviewState(null, version);
  }
}

async function writeState(state: ReviewState): Promise<void> {
  try {
    await secureStorage.setItem(KEY, JSON.stringify(state));
  } catch {
    // armazenamento indisponível: segue sem gravar
  }
}

function enqueue(task: () => Promise<void>): void {
  chain = chain.then(task).catch(() => {});
}

async function maybePrompt(): Promise<void> {
  if (promptedThisLaunch) return;
  const version = appVersion();
  const state = await readState();
  if (!isReviewEligible(state, Date.now(), version)) return;

  let available = false;
  try {
    available = (await StoreReview.isAvailableAsync()) && (await StoreReview.hasAction());
  } catch {
    return;
  }
  if (!available) return;

  // Espera a tela assentar, para o diálogo não cobrir o carregamento.
  await new Promise((resolve) => setTimeout(resolve, 1400));
  if (promptedThisLaunch) return;
  const latest = await readState();
  if (!isReviewEligible(latest, Date.now(), version)) return;

  // Marca antes de pedir: se o sistema não mostrar o diálogo, não insistimos nesta versão à toa.
  promptedThisLaunch = true;
  await writeState(markReviewPrompted(latest, Date.now(), version));
  try {
    await StoreReview.requestReview();
  } catch {
    // o diálogo nativo falhou; o app continua
  }
}

/** Resumo da manhã ou dashboard carregou com sucesso. Conta uma vez por sessão do app. */
export function noteSummaryOpened(): void {
  enqueue(async () => {
    const state = await readState();
    const next = recordSummarySession(state, sessionId);
    if (next !== state) await writeState(next);
    await maybePrompt();
  });
}

/** O parceiro enviou o link do cliente pelo compartilhar do celular. */
export function noteClientLinkShared(): void {
  enqueue(async () => {
    const state = await readState();
    const next = recordClientShare(state);
    if (next !== state) await writeState(next);
    await maybePrompt();
  });
}
