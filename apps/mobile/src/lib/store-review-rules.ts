// Regras de quando pedir a avaliação na loja. Funções puras, sem React Native,
// para os testes cobrirem elegibilidade, sessões distintas, cooldown e limite
// por versão sem abrir o diálogo nativo.

export const REVIEW_COOLDOWN_MS = 90 * 24 * 60 * 60 * 1000;
export const REVIEW_MAX_PER_VERSION = 2;
export const REVIEW_SESSIONS_NEEDED = 3;
const SESSION_CAP = 12;

export type ReviewState = {
  /** Identificadores das sessões em que o resumo ou um dashboard abriu com sucesso. */
  summarySessions: string[];
  /** A pessoa já enviou o primeiro link de cliente. */
  sharedClientLink: boolean;
  /** Versão do app em que as solicitações abaixo foram contadas. */
  version: string;
  promptsForVersion: number;
  lastPromptAt: number | null;
};

export function emptyReviewState(version: string): ReviewState {
  return {
    summarySessions: [],
    sharedClientLink: false,
    version,
    promptsForVersion: 0,
    lastPromptAt: null,
  };
}

export function normalizeReviewState(raw: unknown, version: string): ReviewState {
  const base = emptyReviewState(version);
  if (!raw || typeof raw !== "object") return base;
  const o = raw as Partial<ReviewState>;
  const sessions = Array.isArray(o.summarySessions) ? o.summarySessions.filter((s): s is string => typeof s === "string" && s.length > 0) : [];
  const storedVersion = typeof o.version === "string" && o.version ? o.version : version;
  const sameVersion = storedVersion === version;
  return {
    summarySessions: sessions.slice(-SESSION_CAP),
    sharedClientLink: o.sharedClientLink === true,
    version,
    promptsForVersion: sameVersion && typeof o.promptsForVersion === "number" && o.promptsForVersion > 0 ? Math.floor(o.promptsForVersion) : 0,
    lastPromptAt: typeof o.lastPromptAt === "number" && Number.isFinite(o.lastPromptAt) ? o.lastPromptAt : null,
  };
}

/** Registra que esta sessão abriu o resumo ou um dashboard. A mesma sessão conta uma vez. */
export function recordSummarySession(state: ReviewState, sessionId: string): ReviewState {
  if (!sessionId || state.summarySessions.includes(sessionId)) return state;
  return { ...state, summarySessions: [...state.summarySessions, sessionId].slice(-SESSION_CAP) };
}

export function recordClientShare(state: ReviewState): ReviewState {
  if (state.sharedClientLink) return state;
  return { ...state, sharedClientLink: true };
}

export function hasValueMoment(state: ReviewState): boolean {
  return state.sharedClientLink || state.summarySessions.length >= REVIEW_SESSIONS_NEEDED;
}

export function isReviewEligible(state: ReviewState, now: number, version: string): boolean {
  if (!hasValueMoment(state)) return false;
  const prompts = state.version === version ? state.promptsForVersion : 0;
  if (prompts >= REVIEW_MAX_PER_VERSION) return false;
  if (state.lastPromptAt !== null && now - state.lastPromptAt < REVIEW_COOLDOWN_MS) return false;
  return true;
}

export function markReviewPrompted(state: ReviewState, now: number, version: string): ReviewState {
  const prompts = state.version === version ? state.promptsForVersion : 0;
  return { ...state, version, promptsForVersion: prompts + 1, lastPromptAt: now };
}
