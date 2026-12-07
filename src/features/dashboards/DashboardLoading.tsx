"use client";

// Carregando o dashboard: a silhueta da tela de verdade (barra do topo, indicadores e os blocos
// na mesma grade), com um brilho que atravessa a tela inteira de uma vez, os gráficos se
// desenhando e uma barra de progresso com o passo da vez. Cabe na janela, sem rolagem, e usa só
// as cores do tema: vale no painel e no link do cliente, em qualquer visual.
//
// A barra é uma estimativa (anda rápido no começo, desacelera e espera em 94% até a tela abrir):
// o servidor não informa o quanto falta.

import { useEffect, useState } from "react";

const STEPS = ["Abrindo o dashboard", "Buscando os números das contas", "Calculando os indicadores", "Desenhando os gráficos"];
/** Tempo em que a barra chega perto do fim, em segundos. */
const SECONDS = 6;
const CEILING = 94;

// A tela passa por duas esperas seguidas (a página, depois os dados), cada uma com este
// componente. O relógio fica fora dele para a barra seguir de onde estava em vez de voltar ao
// zero; depois de um intervalo sem ninguém esperando, começa de novo.
let startedAt = 0;
let seenAt = 0;
const RESTART_AFTER_MS = 1200;

function elapsedSeconds(): number {
  const now = performance.now();
  if (!startedAt || now - seenAt > RESTART_AFTER_MS) startedAt = now;
  seenAt = now;
  return (now - startedAt) / 1000;
}

export function progressAt(seconds: number): number {
  return Math.min(CEILING, 100 * (1 - Math.exp(-seconds / (SECONDS / 2.2))));
}

function useProgress(): number {
  const [pct, setPct] = useState(4);
  useEffect(() => {
    const tick = () => setPct(Math.max(4, progressAt(elapsedSeconds())));
    const first = window.setTimeout(tick, 0);
    const id = window.setInterval(tick, 120);
    return () => {
      window.clearTimeout(first);
      window.clearInterval(id);
    };
  }, []);
  return pct;
}

const SPARKS = [
  "M0 15 L9 11 L18 14 L27 7 L36 12 L45 9 L54 16 L63 8 L72 11 L81 5 L90 10 L100 6",
  "M0 9 L9 13 L18 8 L27 15 L36 10 L45 14 L54 7 L63 12 L72 6 L81 13 L90 9 L100 12",
  "M0 17 L9 14 L18 16 L27 11 L36 13 L45 8 L54 11 L63 6 L72 9 L81 7 L90 4 L100 7",
  "M0 8 L9 12 L18 6 L27 10 L36 15 L45 11 L54 13 L63 9 L72 14 L81 10 L90 12 L100 8",
];

/** Um indicador: rótulo, valor e a linha pequena. Os quatro últimos só aparecem em tela larga. */
function Kpi({ i }: { i: number }) {
  const meter = i % 4 === 0;
  return (
    <div className={`h-[92px] rounded-card border border-line/70 bg-card p-3 ${i >= 4 ? "hidden xl:block" : ""}`}>
      <div className="sk h-2 rounded-full" style={{ width: `${44 + ((i * 17) % 34)}%` }} />
      <div className="sk mt-2.5 h-5 rounded-control" style={{ width: `${48 + ((i * 23) % 30)}%` }} />
      {meter ? (
        <div className="sk mt-4 h-1.5 w-full rounded-full" />
      ) : (
        <svg viewBox="0 0 100 22" preserveAspectRatio="none" className="mt-2 h-6 w-full" aria-hidden>
          <path d={SPARKS[i % SPARKS.length]} pathLength={1} className="sk-line" style={{ animationDelay: `${i * 90}ms` }} fill="none" stroke="currentColor" strokeWidth={1.5} vectorEffect="non-scaling-stroke" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      )}
    </div>
  );
}

function BlockHead({ wide = false }: { wide?: boolean }) {
  return (
    <div className="space-y-2">
      <div className={`sk h-3.5 rounded-control ${wide ? "w-40" : "w-28"}`} />
      {wide && <div className="sk h-2.5 w-64 max-w-[70%] rounded-full" />}
    </div>
  );
}

/** O gráfico grande: as linhas se desenham por trás do aviso com a barra de progresso. */
function ChartBlock({ pct, step }: { pct: number; step: string }) {
  return (
    <div className="relative flex min-h-0 flex-col rounded-card border border-line/70 bg-card p-4">
      <div className="flex items-start justify-between gap-3">
        <BlockHead wide />
        <div className="sk hidden h-8 w-44 rounded-full sm:block" />
      </div>
      <div className="mt-3 flex gap-2">
        <div className="sk h-6 w-24 rounded-full" />
        <div className="sk h-6 w-20 rounded-full" />
        <div className="sk h-6 w-24 rounded-full" />
      </div>
      <div className="relative mt-3 min-h-0 flex-1">
        <svg viewBox="0 0 600 240" preserveAspectRatio="none" className="absolute inset-0 size-full" aria-hidden>
          {[20, 80, 140, 200].map((y) => (
            <line key={y} x1={0} x2={600} y1={y} y2={y} stroke="var(--line)" strokeWidth={1} strokeDasharray="3 5" vectorEffect="non-scaling-stroke" />
          ))}
          <path
            d="M0 70 L40 96 L80 118 L120 128 L160 122 L200 134 L240 150 L280 126 L320 124 L360 116 L400 104 L440 112 L480 100 L520 108 L560 96 L600 78"
            pathLength={1}
            className="sk-line text-accent"
            fill="none"
            stroke="currentColor"
            strokeWidth={2}
            vectorEffect="non-scaling-stroke"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path
            d="M0 150 L40 176 L80 196 L120 192 L160 204 L200 214 L240 188 L280 184 L320 190 L360 178 L400 186 L440 170 L480 176 L520 164 L560 172 L600 158"
            pathLength={1}
            className="sk-line"
            style={{ animationDelay: "220ms" }}
            fill="none"
            stroke="currentColor"
            strokeWidth={2}
            vectorEffect="non-scaling-stroke"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
        <div className="absolute inset-0 flex items-center justify-center p-3">
          <div className="w-full max-w-[320px] rounded-[18px] border border-line/80 bg-[color-mix(in_srgb,var(--card)_88%,transparent)] px-5 py-4 text-center shadow-[0_18px_44px_-26px_rgb(0_0_0/0.55)] backdrop-blur-md">
            <p className="text-[13.5px] font-medium text-fg" aria-live="polite">
              {step}…
            </p>
            <div className="mt-3 flex items-center gap-2.5">
              <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-line" role="progressbar" aria-label="Carregando o dashboard" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(pct)}>
                <div className="sk-bar h-full rounded-full bg-accent transition-[width] duration-300 ease-out" style={{ width: `${pct}%` }} />
              </div>
              <span className="w-9 text-right text-[12px] text-fg-2 tabular-nums">{Math.round(pct)}%</span>
            </div>
          </div>
        </div>
      </div>
      <div className="mt-3 flex justify-between">
        {[0, 1, 2, 3, 4, 5].map((i) => (
          <div key={i} className={`sk h-2 w-9 rounded-full ${i % 2 ? "hidden sm:block" : ""}`} />
        ))}
      </div>
    </div>
  );
}

/** O bloco do meio: etapas que afunilam. */
function FunnelBlock() {
  return (
    <div className="hidden min-h-0 flex-col rounded-card border border-line/70 bg-card p-4 lg:flex">
      <BlockHead />
      <div className="mt-4 flex min-h-0 flex-1 flex-col justify-around gap-3">
        {[100, 72, 46, 28].map((w, i) => (
          <div key={w} className="space-y-1.5">
            <div className="sk h-2 w-14 rounded-full" />
            <div className="sk h-7 rounded-control" style={{ width: `${w}%`, animationDelay: `${i * 80}ms` }} />
          </div>
        ))}
      </div>
    </div>
  );
}

/** O bloco da direita: uma lista ordenada. */
function ListBlock() {
  return (
    <div className="hidden min-h-0 flex-col rounded-card border border-line/70 bg-card p-4 lg:flex">
      <BlockHead />
      <div className="mt-3 flex min-h-0 flex-1 flex-col justify-around divide-y divide-line/60">
        {[78, 64, 70, 52, 58].map((w, i) => (
          <div key={i} className="flex items-center gap-3 py-2.5">
            <div className="sk size-4 shrink-0 rounded-full" />
            <div className="min-w-0 flex-1 space-y-1.5">
              <div className="sk h-2.5 rounded-full" style={{ width: `${w}%` }} />
              <div className="sk h-2 w-16 rounded-full" />
            </div>
            <div className="sk h-2.5 w-10 shrink-0 rounded-full" />
          </div>
        ))}
      </div>
    </div>
  );
}

export function DashboardLoading() {
  const pct = useProgress();
  const step = STEPS[Math.min(STEPS.length - 1, Math.floor((pct / CEILING) * STEPS.length))];
  return (
    <div className="sk-root space-y-3" role="status" aria-busy="true" aria-label="Carregando o dashboard">
      {/* a barra do topo: marca, nome, período e as abas */}
      <div className="rounded-[20px] border border-line/80 bg-[color-mix(in_srgb,var(--card)_80%,transparent)] px-3 py-2.5">
        <div className="flex items-center gap-3">
          <div className="sk size-9 shrink-0 rounded-[10px]" />
          <div className="min-w-0 flex-1 space-y-2">
            <div className="sk h-4 w-60 max-w-full rounded-control" />
            <div className="sk h-2.5 w-28 rounded-full" />
          </div>
          <div className="sk hidden h-9 w-72 rounded-full md:block" />
          <div className="sk hidden h-9 w-36 rounded-full md:block" />
        </div>
        <div className="mt-2.5 flex gap-2 overflow-hidden border-t border-line/70 pt-2.5">
          {[104, 92, 96, 84, 108, 132, 96].map((w, i) => (
            <div key={i} className={`sk h-8 shrink-0 rounded-full ${i > 2 ? "hidden md:block" : ""}`} style={{ width: w }} />
          ))}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-2.5 md:grid-cols-4 xl:grid-cols-8">
        {[0, 1, 2, 3, 4, 5, 6, 7].map((i) => (
          <Kpi key={i} i={i} />
        ))}
      </div>

      <div className="grid h-[max(300px,calc(100dvh-470px))] gap-3 lg:h-[max(340px,calc(100dvh-350px))] lg:grid-cols-[2fr_1fr_1fr]">
        <ChartBlock pct={pct} step={step} />
        <FunnelBlock />
        <ListBlock />
      </div>
    </div>
  );
}
