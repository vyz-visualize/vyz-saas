"use client";

// Selo "Rastreamento" no topo do dashboard: verde (tudo certo), amarelo (atenção) ou vermelho
// (problema). Abre o painel com cada alerta: o que aconteceu, desde quando, onde, o impacto e o
// que fazer. Interno do gestor: o dashboard só mostra no modo Apresentar e no link do cliente
// com a opção ligada (show_tracking_alerts).

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useState, useTransition } from "react";
import { Modal } from "@/components/ui/kit";
import { btn } from "@/components/ui/styles";
import { checkTrackingNow, setTrackingVisibleToClient } from "@/server/tracking/actions";
import { DATASET_ACCESS_STEPS, describeAlert, SEVERITY_LABEL, sinceLabel } from "./describe";
import { trackingLevel, type TrackingAlertDTO, type TrackingLevel, type TrackingStatus } from "./types";

const LEVEL: Record<TrackingLevel, { label: string; dot: string; text: string }> = {
  unchecked: { label: "Rastreamento: não verificado", dot: "bg-fg-2/40", text: "text-fg-2" },
  ok: { label: "Rastreamento OK", dot: "bg-[#1f9d55]", text: "text-fg-2" },
  attention: { label: "Rastreamento: atenção", dot: "bg-warning", text: "text-fg" },
  problem: { label: "Rastreamento: problema", dot: "bg-error", text: "text-error" },
};

const SEVERITY_TONE = { high: "bg-error/12 text-error", medium: "bg-warning/18 text-fg", low: "bg-surface-2 text-fg-2" } as const;

const whenLabel = (iso: string) =>
  new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }).format(new Date(iso)).replace(", ", " às ");

type Props = {
  status: TrackingStatus;
  /** Pode rodar "Verificar agora" e mudar a opção (member). */
  canEdit?: boolean;
  /** A opção do dashboard; sem ela (página de contas), o painel não mostra a chave. */
  dashboard?: { id: string; showToClient: boolean };
};

/** Endereço com ?rastreamento=1 (o botão "Abrir Rastreamento" do assistente VYZ): o painel abre sozinho. */
export const TRACKING_PARAM = "rastreamento";

export function TrackingChip({ status, canEdit = false, dashboard }: Props) {
  const [manual, setManual] = useState(false);
  const params = useSearchParams();
  const pathname = usePathname();
  const router = useRouter();
  const wanted = params.get(TRACKING_PARAM) === "1";
  const open = manual || wanted;
  const close = () => {
    setManual(false);
    if (!wanted) return;
    const rest = new URLSearchParams(params);
    rest.delete(TRACKING_PARAM);
    router.replace(rest.size ? `${pathname}?${rest}` : pathname, { scroll: false });
  };
  const level = trackingLevel(status);
  const l = LEVEL[level];
  const count = status.alerts.length;
  const notices = status.notices.length;
  return (
    <>
      <button
        type="button"
        onClick={() => setManual(true)}
        data-tracking={level}
        className={`inline-flex items-center gap-1.5 rounded-chip border border-line px-2 py-0.5 text-[11.5px] whitespace-nowrap hover:border-fg-2/50 ${l.text}`}
        title="Erros possíveis no pixel e na coleta de eventos"
      >
        <span aria-hidden className={`size-2 rounded-full ${l.dot}`} />
        {level === "ok" || level === "unchecked" ? l.label : `Rastreamento · ${count} ${count === 1 ? "alerta" : "alertas"}`}
        {notices > 0 && <span className="text-fg-2">· {notices === 1 ? "1 aviso" : `${notices} avisos`}</span>}
      </button>
      <Modal open={open} onClose={close} title="Rastreamento" wide>
        <TrackingPanel status={status} canEdit={canEdit} dashboard={dashboard} />
      </Modal>
    </>
  );
}

export function TrackingPanel({ status, canEdit, dashboard }: Props) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [message, setMessage] = useState<string | null>(null);
  const [show, setShow] = useState(dashboard?.showToClient ?? false);
  const lastDay = status.lastDay;

  const verify = () =>
    start(async () => {
      setMessage(null);
      const r = await checkTrackingNow();
      if (!r.ok) setMessage(r.error.message);
      else {
        setMessage(r.data.fired ? `Verificado: ${r.data.fired} ${r.data.fired === 1 ? "alerta" : "alertas"} em ${r.data.accounts} ${r.data.accounts === 1 ? "conta" : "contas"}.` : `Verificado: nada estranho em ${r.data.accounts} ${r.data.accounts === 1 ? "conta" : "contas"}.`);
        router.refresh();
      }
    });

  const toggle = (next: boolean) =>
    start(async () => {
      if (!dashboard) return;
      setShow(next);
      const r = await setTrackingVisibleToClient(dashboard.id, next);
      if (!r.ok) {
        setShow(!next);
        setMessage(r.error.message);
      }
    });

  return (
    <div className="space-y-4 text-[14px]">
      <p className="text-fg-2">
        O VYZ compara os números de cada conta e campanha com os 28 dias anteriores e lê na Meta a saúde de cada pixel (último disparo, avisos do Gerenciador de Eventos, correspondência, deduplicação, cobertura do servidor e atraso). Avisa quando algo indica erro no pixel ou na coleta de eventos.
        {status.lastRunAt ? ` Última verificação: ${whenLabel(status.lastRunAt)}.` : " Ainda não verificado."}
      </p>

      {status.alerts.length === 0 && !status.lastRunAt ? (
        <p className="rounded-card border border-line bg-surface-2 px-4 py-3" data-tracking-empty="unchecked">
          <span aria-hidden className="mr-2 inline-block size-2 rounded-full bg-fg-2/40" />
          {status.accounts === 1 ? "A conta do Meta ainda não foi verificada" : `As ${status.accounts} contas do Meta ainda não foram verificadas`}. A verificação roda depois da próxima sincronização de anúncios{canEdit ? ", ou agora, em Verificar agora" : ""}.
        </p>
      ) : status.alerts.length === 0 ? (
        <p className="rounded-card border border-line bg-surface-2 px-4 py-3">
          <span aria-hidden className="mr-2 inline-block size-2 rounded-full bg-[#1f9d55]" />
          Nada estranho nos números e nos pixels {status.accounts === 1 ? "da conta" : `das ${status.accounts} contas`} do Meta.
        </p>
      ) : (
        <ul className="space-y-3">
          {status.alerts.map((a) => (
            <AlertItem key={a.id} alert={a} lastDay={lastDay} />
          ))}
        </ul>
      )}

      {status.notices.map((n) => (
        <NoticeItem key={n.id} notice={n} />
      ))}

      {(canEdit || message) && (
        <div className="flex flex-wrap items-center gap-3 border-t border-line pt-4">
          {canEdit && (
            <button type="button" onClick={verify} disabled={pending} className={btn.subtle}>
              {pending ? "Verificando…" : "Verificar agora"}
            </button>
          )}
          {message && (
            <span role="status" className="text-[13px] text-fg-2">
              {message}
            </span>
          )}
        </div>
      )}
      {canEdit && dashboard && (
        <label className="flex items-start gap-2 text-[13px] text-fg-2">
          <input type="checkbox" checked={show} disabled={pending} onChange={(e) => toggle(e.target.checked)} className="mt-0.5" />
          Mostrar este selo também no modo Apresentar e no link do cliente (por padrão, só você e a equipe veem).
        </label>
      )}
    </div>
  );
}

const whereOf = (a: TrackingAlertDTO) =>
  [a.accountName, a.campaignName && `campanha ${a.campaignName}`, typeof a.details.pixelName === "string" && `pixel ${a.details.pixelName}`, a.event && `evento ${a.event}`].filter(Boolean).join(" · ");

/** Informação (não alerta): "sem acesso ao pixel", com o passo a passo no Gerenciador de Negócios. */
function NoticeItem({ notice }: { notice: TrackingAlertDTO }) {
  const t = describeAlert(notice);
  return (
    <div className="rounded-card border border-line bg-surface-2 p-4" data-tracking-rule={notice.rule} role="note">
      <div className="flex flex-wrap items-center gap-2">
        <span className="rounded-chip bg-card px-2 py-0.5 text-[11.5px] font-semibold text-fg-2">Informação</span>
        <strong className="text-fg">{t.title}</strong>
      </div>
      <p className="mt-1 text-[12.5px] text-fg-2">{whereOf(notice)}</p>
      <p className="mt-2 text-fg">{t.what}</p>
      <p className="mt-1 text-fg-2">{t.impact}</p>
      <p className="mt-3 font-semibold text-fg">No Gerenciador de Negócios:</p>
      <ol className="mt-1 list-decimal space-y-0.5 pl-5 text-fg-2">
        {DATASET_ACCESS_STEPS.map((s) => (
          <li key={s}>{s}</li>
        ))}
      </ol>
    </div>
  );
}

function AlertItem({ alert, lastDay }: { alert: TrackingAlertDTO; lastDay: string }) {
  const t = describeAlert(alert);
  const where = whereOf(alert);
  return (
    <li className="rounded-card border border-line p-4" data-tracking-rule={alert.rule}>
      <div className="flex flex-wrap items-center gap-2">
        <span className={`rounded-chip px-2 py-0.5 text-[11.5px] font-semibold ${SEVERITY_TONE[alert.severity]}`}>{SEVERITY_LABEL[alert.severity]}</span>
        <strong className="text-fg">{t.title}</strong>
        <span className="text-[12.5px] text-fg-2">{sinceLabel(alert.since, lastDay)}</span>
      </div>
      <p className="mt-1 text-[12.5px] text-fg-2">{where}</p>
      <p className="mt-2 text-fg">{t.what}</p>
      <p className="mt-2 text-fg-2">
        <span className="font-semibold text-fg">Impacto: </span>
        {t.impact}
      </p>
      <p className="mt-1 text-fg-2">
        <span className="font-semibold text-fg">O que fazer: </span>
        {t.todo}
      </p>
    </li>
  );
}
