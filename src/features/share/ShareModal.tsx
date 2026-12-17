"use client";

import { Check, Copy, ExternalLink, Link as LinkIcon, ShieldCheck } from "lucide-react";
import Link from "next/link";
import { useRef, useState, useTransition } from "react";
import { Checkbox, Modal, SelectField, TextField } from "@/components/ui/kit";
import { btn } from "@/components/ui/styles";
import { ddmmyyyy } from "@/lib/format";
import { createShareLink, type CreatedShareLink } from "@/server/share/actions";
import { EXPIRY_OPTIONS, type ExpiryOption } from "./links";
import { shareMessage } from "./message";
import { appPublished } from "@/lib/store-links";
import { copyToClipboard } from "@/lib/clipboard";

// rodapé dos modais de compartilhar: o principal por último no código; à direita no computador e, no celular, em cima e na largura toda
const footer = "flex flex-col-reverse gap-2 pt-1 sm:flex-row sm:flex-wrap sm:justify-end max-sm:[&>*]:w-full";
const ghost = btn.ghost.replace("h-10 px-3", "h-9 px-3 text-[13.5px]");

/**
 * Gera um link só de leitura no servidor. O link completo aparece só aqui, uma
 * vez: o VYZ guarda apenas uma impressão dele (para revogar e contar visitas).
 * Um link por pessoa (com o nome dela) diz, na aba Acessos do workspace, quem abriu.
 */
export function ShareModal({ open, onClose, dashboard, initialLink = null }: { open: boolean; onClose: () => void; dashboard: { id: string; name: string; live: boolean }; /** Só a bancada usa: abre já com um link gerado. */ initialLink?: CreatedShareLink | null }) {
  const [expires, setExpires] = useState<ExpiryOption>("30");
  const [hideSpend, setHideSpend] = useState(false);
  const [recipient, setRecipient] = useState("");
  const [link, setLink] = useState<CreatedShareLink | null>(initialLink);
  const [error, setError] = useState<string | null>(null);
  // o que foi copiado por último: a mensagem pronta ou só o link; e o que não deu para copiar
  const [copied, setCopied] = useState<"message" | "link" | null>(null);
  const [failed, setFailed] = useState<"message" | "link" | null>(null);
  // a caixa do link gerado (dentro do diálogo): o plano B da cópia e o campo para copiar à mão
  const box = useRef<HTMLDivElement>(null);
  const messageField = useRef<HTMLTextAreaElement>(null);
  const linkField = useRef<HTMLInputElement>(null);
  const withApp = appPublished();

  /** Copia já no clique (sem await antes); se o navegador recusar, mostra o texto selecionado para Cmd+C. */
  async function copy(what: "message" | "link", text: string) {
    const ok = await copyToClipboard(text, box.current);
    setCopied(ok ? what : null);
    setFailed(ok ? null : what);
    if (!ok)
      requestAnimationFrame(() => {
        const field = what === "link" ? linkField.current : messageField.current;
        field?.focus();
        field?.select();
      });
  }
  const [message, setMessage] = useState(() => (initialLink ? shareMessage({ dashboard: dashboard.name, recipient: initialLink.recipientName, url: initialLink.url, expiresAt: initialLink.expiresAt, withApp: appPublished() }) : ""));
  const [pending, start] = useTransition();

  function create() {
    setError(null);
    start(async () => {
      const r = await createShareLink({ dashboardId: dashboard.id, expires, hideSpend, recipientName: recipient });
      if (!r.ok) return setError(r.error.message);
      setLink(r.data);
      setMessage(shareMessage({ dashboard: dashboard.name, recipient: r.data.recipientName, url: r.data.url, expiresAt: r.data.expiresAt, withApp: appPublished() }));
      setCopied(null);
      setFailed(null);
    });
  }

  function close() {
    onClose();
    setLink(null);
    setError(null);
    setRecipient("");
    setCopied(null);
    setFailed(null);
  }

  return (
    <Modal open={open} onClose={close} title="Compartilhar dashboard">
      <div className="space-y-4 text-[14px]">
        <p className="leading-relaxed text-fg-2">
          Quem tiver o link vê <strong className="text-fg">{dashboard.name}</strong> só para leitura, sem entrar no VYZ{dashboard.live ? ", com os números das contas ligadas" : ", com os dados de exemplo"}.
        </p>
        {!link ? (
          <>
            <TextField
              label="Para quem é este link?"
              value={recipient}
              onChange={setRecipient}
              placeholder="Ex.: Maria, diretora de marketing"
              hint="Um link por pessoa: em Acessos você vê quem abriu, quando e por quanto tempo."
            />
            <SelectField label="Expira em" value={expires} onChange={(v) => setExpires(v as ExpiryOption)} options={EXPIRY_OPTIONS.map((o) => ({ value: o.value, label: o.label }))} />
            <div className="rounded-control bg-surface-2 px-3.5 py-3">
              <Checkbox label="Esconder os valores de investimento" hint={hideSpend ? "Métricas de custo e ROAS também ficam ocultas, para o valor investido não poder ser recalculado." : undefined} checked={hideSpend} onChange={setHideSpend} />
            </div>
            {error && (
              <p role="alert" className="rounded-control border border-error/40 bg-error-soft px-3 py-2.5 text-[13px] text-error-fg">
                {error}
              </p>
            )}
            <div className={footer}>
              <button type="button" onClick={close} disabled={pending} className={ghost}>
                Cancelar
              </button>
              <button type="button" onClick={create} disabled={pending} className={btn.small}>
                {pending ? "Gerando…" : "Gerar link"}
              </button>
            </div>
          </>
        ) : (
          <div ref={box} className="space-y-3 rounded-card border border-line bg-card p-4">
            <p className="flex items-start gap-2 text-[13px] leading-snug font-medium text-fg">
              <ShieldCheck size={16} aria-hidden className="mt-px shrink-0 text-accent" />
              Copie agora: por segurança, o link completo não aparece de novo depois de fechar.
            </p>
            <label className="block space-y-1.5">
              <span className="text-[13px] font-medium text-fg">Mensagem pronta para o cliente</span>
              <textarea
                ref={messageField}
                value={message}
                onChange={(e) => {
                  setMessage(e.target.value);
                  setCopied(null);
                  setFailed(null);
                }}
                rows={11}
                spellCheck={false}
                className="block w-full resize-y rounded-control border border-line bg-surface-2 px-3 py-2.5 text-[13px] leading-relaxed text-fg outline-none focus-visible:ring-2 focus-visible:ring-accent"
              />
              <span className="block text-[12.5px] leading-snug text-fg-2">
                Pode editar antes de copiar. Ela já leva o link{withApp ? " e o caminho para o cliente ver no app Vyzualize, entrando com Google, Apple ou e-mail" : ""}.
              </span>
            </label>
            {failed && (
              <div role="alert" className="space-y-2 rounded-control border border-warning/60 bg-warning/10 px-3 py-2.5 text-[13px]" data-copia-falhou={failed}>
                <p className="font-medium text-fg">Não deu para copiar. Selecione e copie com Cmd+C{failed === "message" ? " (a mensagem acima já está selecionada)" : ""}.</p>
                {failed === "link" && (
                  <input
                    ref={linkField}
                    readOnly
                    value={link.url}
                    aria-label="Link do dashboard"
                    onFocus={(e) => e.currentTarget.select()}
                    className="block h-9 w-full rounded-control border border-line bg-bg px-2.5 text-[13px] text-fg outline-none focus-visible:ring-2 focus-visible:ring-accent"
                  />
                )}
              </div>
            )}
            <p className="text-[12.5px] text-fg-2">
              {link.recipientName ? `Para ${link.recipientName} · ` : ""}
              {link.expiresAt ? `Vale até ${ddmmyyyy(new Date(link.expiresAt))}` : "Não expira"}
              {link.hideSpend ? " · investimento oculto" : ""}
            </p>
            <div className={footer}>
              <button
                type="button"
                className={ghost}
                onClick={() => {
                  setLink(null);
                  setRecipient("");
                  setFailed(null);
                }}
              >
                Gerar outro
              </button>
              <a href={link.url} target="_blank" rel="noopener noreferrer" className={ghost}>
                <ExternalLink size={15} aria-hidden /> Abrir
              </a>
              <button
                type="button"
                className={ghost}
                onClick={() => void copy("link", link.url)}
              >
                {copied === "link" ? <Check size={15} aria-hidden /> : <LinkIcon size={15} aria-hidden />} {copied === "link" ? "Link copiado" : "Copiar só o link"}
              </button>
              <button
                type="button"
                className={btn.small}
                onClick={() => void copy("message", message)}
              >
                {copied === "message" ? <Check size={15} aria-hidden /> : <Copy size={15} aria-hidden />} {copied === "message" ? "Mensagem copiada" : "Copiar mensagem"}
              </button>
            </div>
            <span className="sr-only" aria-live="polite">
              {copied === "message" ? "Mensagem copiada" : copied === "link" ? "Link copiado" : failed ? "Não deu para copiar" : ""}
            </span>
          </div>
        )}
        <p className="text-[12.5px] leading-snug text-fg-2">
          <Link href="/painel/compartilhar#h-links" className="font-semibold text-accent underline-offset-4 hover:underline">
            Ver os links e as visitas
          </Link>{" "}
          (para revogar um link ou ver quem abriu).
        </p>
      </div>
    </Modal>
  );
}
