"use client";

// Estado do assistente VYZ: conversa (só na memória desta aba), abrir/fechar
// (botão, barra e ⌘K/Ctrl+K), pergunta → contexto do servidor → motor →
// ação, digitação simulada, voz (só nos planos com agentVoice) e o "Mostrar
// no painel".

import { useRouter } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { setTheme } from "@/components/ui/ThemeToggle";
import { hasFilters, parseFilters } from "@/features/analytics/filters";
import { useWorkspace } from "@/features/workspace/workspace";
import {
  askAgent,
  deleteAgentConversation,
  listAgentConversations,
  loadAgentConversation,
  type ConversationSummary,
} from "@/server/agent/actions";
import type { AgentAnswer, AgentTarget } from "./engine";
import type { MascotState } from "./Mascot";
import { listen, speak, stripWakeWord } from "./voice";

export type Message = { id: number; role: "user" | "vyz"; text: string; answer?: AgentAnswer; shown: number };

type AgentState = {
  open: boolean;
  setOpen: (v: boolean) => void;
  messages: Message[];
  ask: (q: string) => void;
  clear: () => void;
  busy: boolean;
  conversations: ConversationSummary[];
  activeConversationId: string | null;
  historyLoading: boolean;
  refreshHistory: () => Promise<void>;
  openConversation: (id: string) => Promise<void>;
  removeConversation: (id: string) => Promise<void>;
  mascot: MascotState;
  engineLabel: string;
  /** Plano libera voz (microfone e leitura em voz alta)? */
  voiceAllowed: boolean;
  speakerOn: boolean;
  setSpeakerOn: (v: boolean) => void;
  listening: boolean;
  toggleMic: () => void;
  interim: string;
  micError: string | null;
  caption: string | null;
  showOnPanel: (t: AgentTarget) => void;
};

const Ctx = createContext<AgentState | null>(null);
export function useAgent() {
  const v = useContext(Ctx);
  if (!v) throw new Error("useAgent fora do AgentProvider");
  return v;
}

/** O dashboard aberto na tela (escopo dos alertas de rastreamento), com ou sem filtro. */
const openDashboardId = () => /^\/painel\/dashboards\/([0-9a-f-]{36})\/?$/.exec(window.location.pathname)?.[1];

/** Pergunta feita num dashboard com filtros: lido na hora, da URL (é ela que guarda os filtros). */
function dashboardFocus() {
  const dashboardId = openDashboardId();
  const { search } = window.location;
  return dashboardId && hasFilters(parseFilters(new URLSearchParams(search))) ? { dashboardId, search } : undefined;
}

/** Envia a pergunta para o servidor (VYZ com IA nos planos elegíveis ou motor local) e guarda o histórico. */
async function answerFor(question: string, conversationId: string | null): Promise<{ answer: AgentAnswer; conversationId: string | null; engine: "llm" | "local" }> {
  let result: Awaited<ReturnType<typeof askAgent>>;
  try {
    result = await askAgent({ question, focus: dashboardFocus(), openDashboardId: openDashboardId(), conversationId });
  } catch {
    result = { ok: false, error: { code: "unknown", message: "Não consegui falar com o servidor. Confira a conexão e tente de novo." } };
  }
  if (!result.ok) {
    return { answer: { text: result.error.message, spoken: result.error.message, understood: false }, conversationId, engine: "local" };
  }
  return result.data;
}

const reduced = () => typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Espera o alvo aparecer (depois de navegar), rola e destaca. */
function highlightWhenReady(metric: string, timeout = 4000) {
  const t0 = performance.now();
  const tick = () => {
    const el = document.querySelector<HTMLElement>(`[data-vyz-metric="${metric}"]`);
    if (el) {
      el.scrollIntoView({ behavior: reduced() ? "auto" : "smooth", block: "center" });
      el.classList.remove("vyz-highlight");
      void el.offsetWidth; // reinicia a animação
      el.classList.add("vyz-highlight");
      window.setTimeout(() => el.classList.remove("vyz-highlight"), 2200);
      return;
    }
    if (performance.now() - t0 < timeout) requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}

export function AgentProvider({ children }: { children: ReactNode }) {
  const router = useRouter();
  const { ent, session } = useWorkspace();
  const conversationId = useRef<string | null>(null);
  const [activeConversationId, setActiveConversationId] = useState<string | null>(null);
  const [conversations, setConversations] = useState<ConversationSummary[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [engineLabel, setEngineLabel] = useState(ent.agentAi || Boolean(session?.access.trial) ? "VYZ IA" : "local");
  const [open, setOpenState] = useState(false);
  const [messages, setMessages] = useState<Message[]>([]);
  const [busy, setBusy] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const [speakerOn, setSpeakerOn] = useState(true);
  const [listening, setListening] = useState(false);
  const [interim, setInterim] = useState("");
  const [micError, setMicError] = useState<string | null>(null);
  const [caption, setCaption] = useState<string | null>(null);
  const nextId = useRef(1);
  const stopMic = useRef<() => void>(() => {});
  const stopVoice = useRef<() => void>(() => {});
  const typing = useRef<number>(0);
  const voiceAllowed = ent.agentVoice;

  const silence = useCallback(() => {
    stopVoice.current();
    setSpeaking(false);
    setCaption(null);
  }, []);

  const setOpen = useCallback(
    (v: boolean) => {
      setOpenState(v);
      if (!v) {
        // fechar o drawer desliga o microfone e a voz: nada escuta em segundo plano
        stopMic.current();
        setListening(false);
        setInterim("");
        silence();
      }
    },
    [silence],
  );

  // plano sem voz (ex.: trocou para um plano menor): corta na hora
  useEffect(() => {
    if (voiceAllowed) return;
    stopMic.current();
    stopVoice.current();
  }, [voiceAllowed]);

  // ⌘K / Ctrl+K (nenhum outro atalho do painel usa essa tecla)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setOpenState((o) => !o);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  useEffect(() => () => window.clearInterval(typing.current), []);

  const reveal = useCallback((id: number, length: number, done: () => void) => {
    if (reduced()) {
      setMessages((ms) => ms.map((m) => (m.id === id ? { ...m, shown: length } : m)));
      done();
      return;
    }
    window.clearInterval(typing.current);
    const step = Math.max(2, Math.ceil(length / 60));
    typing.current = window.setInterval(() => {
      let finished = false;
      setMessages((ms) =>
        ms.map((m) => {
          if (m.id !== id) return m;
          const shown = Math.min(length, m.shown + step);
          finished = shown >= length;
          return { ...m, shown };
        }),
      );
      if (finished) {
        window.clearInterval(typing.current);
        done();
      }
    }, 16);
  }, []);

  const runAction = useCallback(
    (a: AgentAnswer) => {
      if (a.action?.type === "theme") setTheme(a.action.theme);
      // caminho lido na hora (usePathname exigiria Suspense em volta do painel todo)
      if (a.action?.type === "navigate" && a.action.href !== window.location.pathname) router.push(a.action.href);
    },
    [router],
  );

  const ask = useCallback(
    async (raw: string) => {
      const q = raw.trim();
      if (!q || busy) return;
      silence();
      setMicError(null);
      const userId = nextId.current++;
      setMessages((ms) => [...ms, { id: userId, role: "user", text: q, shown: q.length }]);
      setBusy(true);
      const t0 = performance.now();
      const res = await answerFor(q, conversationId.current);
      conversationId.current = res.conversationId;
      setActiveConversationId(res.conversationId);
      setEngineLabel(res.engine === "llm" ? "VYZ IA" : "local");
      const answer = res.answer;
      // um respiro mínimo de "pensando" (o motor local responde na hora)
      const wait = reduced() ? 0 : Math.max(0, 350 - (performance.now() - t0));
      if (wait) await new Promise((r) => window.setTimeout(r, wait));
      const id = nextId.current++;
      setMessages((ms) => [...ms, { id, role: "vyz", text: answer.text, answer, shown: 0 }]);
      runAction(answer);
      if (voiceAllowed && speakerOn) {
        stopVoice.current = speak(answer.spoken, {
          start: () => {
            setSpeaking(true);
            setCaption(answer.spoken);
          },
          end: () => {
            setSpeaking(false);
            setCaption(null);
          },
        });
      }
      reveal(id, answer.text.length, () => setBusy(false));
    },
    [busy, reveal, runAction, silence, speakerOn, voiceAllowed],
  );

  const toggleMic = useCallback(() => {
    if (!voiceAllowed) return;
    if (listening) {
      stopMic.current();
      setListening(false);
      return;
    }
    silence();
    setMicError(null);
    setInterim("");
    setListening(true);
    stopMic.current = listen({
      onInterim: setInterim,
      onFinal: (text) => {
        setInterim("");
        const { woke, rest } = stripWakeWord(text);
        if (rest) ask(rest);
        else if (woke) ask("oi");
      },
      onError: (msg) => setMicError(msg),
      onEnd: () => {
        setListening(false);
        setInterim("");
      },
    });
  }, [ask, listening, silence, voiceAllowed]);

  const clear = useCallback(() => {
    window.clearInterval(typing.current);
    silence();
    conversationId.current = null;
    setActiveConversationId(null);
    setBusy(false);
    setMessages([]);
    setMicError(null);
  }, [silence]);

  const showOnPanel = useCallback(
    (t: AgentTarget) => {
      const href = `/painel/dashboards/${t.dashboardId}`;
      // no celular o drawer cobre a tela: fecha para mostrar o card
      if (window.matchMedia("(max-width: 639px)").matches) setOpen(false);
      if (window.location.pathname !== href) router.push(href);
      highlightWhenReady(t.metric);
    },
    [router, setOpen],
  );

  const refreshHistory = useCallback(async () => {
    setHistoryLoading(true);
    try {
      const res = await listAgentConversations();
      if (res.ok) setConversations(res.data);
    } finally {
      setHistoryLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!open && !activeConversationId) return;
    let alive = true;
    void listAgentConversations().then((res) => {
      if (alive && res.ok) setConversations(res.data);
    });
    return () => {
      alive = false;
    };
  }, [open, activeConversationId]);

  const openConversation = useCallback(
    async (id: string) => {
      window.clearInterval(typing.current);
      silence();
      setHistoryLoading(true);
      try {
        const res = await loadAgentConversation(id);
        if (!res.ok) return;
        conversationId.current = id;
        setActiveConversationId(id);
        setMessages(
          res.data.map((m) => {
            const localId = nextId.current++;
            if (m.role === "user") {
              return { id: localId, role: "user", text: m.content, shown: m.content.length };
            }
            const reply = m.reply;
            const answer: AgentAnswer = {
              text: reply?.text ?? m.content,
              spoken: reply?.text ?? m.content,
              understood: reply?.understood ?? true,
              ...(reply?.card ? { card: reply.card } : {}),
              ...(reply?.chart ? { chart: reply.chart } : {}),
              ...(reply?.suggestions ? { suggestions: reply.suggestions } : {}),
            };
            return { id: localId, role: "vyz", text: answer.text, answer, shown: answer.text.length };
          }),
        );
      } finally {
        setHistoryLoading(false);
      }
    },
    [silence],
  );

  const removeConversation = useCallback(
    async (id: string) => {
      const res = await deleteAgentConversation(id);
      if (!res.ok) return;
      setConversations((list) => list.filter((c) => c.id !== id));
      if (conversationId.current === id) {
        conversationId.current = null;
        setActiveConversationId(null);
        setMessages([]);
      }
    },
    [],
  );

  const mascot: MascotState = listening ? "listening" : speaking ? "speaking" : busy ? "thinking" : "idle";

  const value: AgentState = {
    open,
    setOpen,
    messages,
    ask,
    clear,
    busy,
    conversations,
    activeConversationId,
    historyLoading,
    refreshHistory,
    openConversation,
    removeConversation,
    mascot,
    engineLabel,
    voiceAllowed,
    speakerOn,
    setSpeakerOn: (v) => {
      setSpeakerOn(v);
      if (!v) silence();
    },
    listening,
    toggleMic,
    interim,
    micError,
    caption: voiceAllowed ? caption : null,
    showOnPanel,
  };
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
