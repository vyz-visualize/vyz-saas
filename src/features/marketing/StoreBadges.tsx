// Botões oficiais das lojas do aplicativo Vyzualize (App Store e Google Play).
// As URLs ficam em lib/public-store-links, para a home, o rodapé e as páginas legais usarem as mesmas.

import { APP_STORE_URL, PLAY_STORE_URL } from "@/lib/public-store-links";

export { APP_STORE_URL, PLAY_STORE_URL };

type BadgeSize = "md" | "sm";

const badge =
  "inline-flex items-center gap-2.5 rounded-[10px] border border-black/80 bg-[#111111] text-white transition-[opacity,transform] duration-200 ease-brand hover:opacity-90 active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent";

const sizeClass: Record<BadgeSize, string> = {
  md: "h-[52px] px-4",
  sm: "h-11 px-3.5",
};

function AppleMark({ size }: { size: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden className="shrink-0 fill-current">
      <path d="M16.37 12.64c.03 3.02 2.65 4.03 2.68 4.04-.02.07-.42 1.44-1.38 2.85-.83 1.22-1.7 2.43-3.06 2.46-1.34.02-1.77-.79-3.3-.79-1.53 0-2.01.77-3.27.82-1.31.05-2.31-1.32-3.15-2.53-1.72-2.48-3.03-7.01-1.27-10.07.87-1.52 2.43-2.48 4.12-2.5 1.29-.03 2.5.87 3.3.87.79 0 2.28-1.07 3.84-.91.65.03 2.49.26 3.67 1.99-.1.06-2.19 1.28-2.18 3.77ZM14.5 5.3c.7-.85 1.17-2.03 1.04-3.2-1.01.04-2.23.67-2.95 1.52-.65.75-1.21 1.95-1.06 3.1 1.12.09 2.27-.57 2.97-1.42Z" />
    </svg>
  );
}

function PlayMark({ size }: { size: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden className="shrink-0">
      <path fill="#00D2FF" d="M3.6 2.3c-.4.4-.6 1-.6 1.8v15.8c0 .8.2 1.4.6 1.8l.1.1 8.9-8.9v-.2L3.7 2.2l-.1.1Z" />
      <path fill="#FFCE00" d="m15.5 15.6-3-3v-.2l3-3 .1.1 3.5 2c1 .6 1 1.5 0 2.1l-3.5 2-.1-.1Z" />
      <path fill="#FF3A44" d="m15.6 15.5-3.1-3.1-8.9 8.9c.3.4.9.4 1.5.1l10.5-6Z" />
      <path fill="#00F076" d="M15.6 8.5 5.1 2.6C4.5 2.2 3.9 2.3 3.6 2.6l8.9 8.9 3.1-3Z" />
    </svg>
  );
}

function StoreBadge({
  href,
  eyebrow,
  name,
  label,
  icon,
  size,
}: {
  href: string;
  eyebrow: string;
  name: string;
  label: string;
  icon: "apple" | "play";
  size: BadgeSize;
}) {
  const iconSize = size === "sm" ? 20 : 24;
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" aria-label={label} className={`${badge} ${sizeClass[size]}`}>
      {icon === "apple" ? <AppleMark size={iconSize} /> : <PlayMark size={iconSize} />}
      <span className="flex flex-col items-start leading-none">
        <span className={`font-medium tracking-wide text-white/80 ${size === "sm" ? "text-[9px]" : "text-[10px]"}`}>{eyebrow}</span>
        <span className={`mt-0.5 font-semibold tracking-tight ${size === "sm" ? "text-[14px]" : "text-[16px]"}`}>{name}</span>
      </span>
    </a>
  );
}

/** Os dois botões das lojas, lado a lado no desktop e empilhados só se a tela for estreita demais. */
export function StoreBadges({ size = "md", className = "" }: { size?: BadgeSize; className?: string }) {
  return (
    <div className={`flex flex-wrap items-center gap-3 ${className}`}>
      <StoreBadge
        href={APP_STORE_URL}
        eyebrow="Baixar na"
        name="App Store"
        label="Baixar na App Store"
        icon="apple"
        size={size}
      />
      <StoreBadge
        href={PLAY_STORE_URL}
        eyebrow="Disponível no"
        name="Google Play"
        label="Disponível no Google Play"
        icon="play"
        size={size}
      />
    </div>
  );
}
