// O que o site e o app dizem igual ao compartilhar um dashboard: a mensagem pronta que quem
// compartilha manda para o cliente (WhatsApp, e-mail) e a frase do rodapé de todo dashboard.
// A mensagem traz o link do navegador e, só com o app publicado numa loja (withApp), o caminho
// do app: a página /r/<token>/app, em que o cliente entra com a conta dele (Apple, Google ou
// e-mail, sem senha criada por ninguém) e o dashboard passa a aparecer no app. Sem o app nas
// lojas, o cliente não teria onde baixar: o trecho fica de fora. Sem o nome das lojas: a
// revisão do iPhone recusa.

/** A frase do rodapé de todo dashboard (painel, link, PDF e app). Some só com a marca VYZ oculta (Personalizado). */
export const DASHBOARD_CREDIT = "Dashboard desenvolvido pela Vyzualize";

/** Endereço da página "ver no app" de um link compartilhado. */
export const appUrlOf = (url: string) => `${url.replace(/\/+$/, "")}/app`;

/** Caminho (sem domínio) da página "ver no app". */
export const appPathOf = (token: string) => `/r/${token}/app`;

/** "Maria, diretora de marketing" → "Maria". Vazio quando o campo não parece um nome. */
export function firstName(recipient: string | null | undefined): string {
  const word = (recipient ?? "").trim().split(/[\s,;:·|/()-]+/)[0] ?? "";
  return /^\p{L}[\p{L}'’]{1,29}$/u.test(word) ? word.charAt(0).toLocaleUpperCase("pt-BR") + word.slice(1) : "";
}

const ddmmyyyy = (iso: string) => {
  const d = new Date(iso);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${p(d.getDate())}/${p(d.getMonth() + 1)}/${d.getFullYear()}`;
};

export type ShareMessageInput = {
  /** Nome do dashboard. */
  dashboard: string;
  /** "Para quem é este link?" (o primeiro nome abre a mensagem). */
  recipient?: string | null;
  /** Link completo (/r/<token>). */
  url: string;
  /** Validade do link; null = não expira. */
  expiresAt?: string | null;
  /** O app está publicado (link de loja configurado)? Só então a mensagem oferece o app. */
  withApp?: boolean;
};

/** O texto pronto para copiar. Quem compartilha pode editar antes de mandar. */
export function shareMessage({ dashboard, recipient, url, expiresAt, withApp = false }: ShareMessageInput): string {
  const name = firstName(recipient);
  return [
    name ? `Olá, ${name}! 👋` : "Olá! 👋",
    "",
    `O dashboard "${dashboard}" está pronto para você acompanhar os resultados sempre que quiser, com os números atualizados.`,
    "",
    "💻 No computador ou no navegador do celular, é só abrir o link:",
    url,
    "",
    ...(withApp ? ["📱 Prefere o app? Veja também pelo app Vyzualize:", appUrlOf(url), "Você entra com Google, Apple ou e-mail. Não precisa de senha nova.", ""] : []),
    ...(expiresAt ? [`O acesso vale até ${ddmmyyyy(expiresAt)}.`] : []),
    "Qualquer dúvida, é só me chamar.",
  ].join("\n");
}
