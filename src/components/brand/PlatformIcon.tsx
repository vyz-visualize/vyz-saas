// Logo de cada ferramenta (Meta, Google Ads, GA4, Instagram...), só o logo, nas cores da marca,
// sem quadrado de fundo: é como as pessoas reconhecem cada plataforma. Os traços vêm do pacote
// simple-icons (CC0); Google Ads, GA4 e Instagram têm mais de uma cor e são desenhados aqui. As
// marcas que o pacote não tem viram um selo com a sigla na cor delas.

import { Database, FileSpreadsheet, Hash } from "lucide-react";
import { useId } from "react";
import {
  siFacebook,
  siGoogleads,
  siGoogleanalytics,
  siGooglesearchconsole,
  siGooglesheets,
  siHubspot,
  siInstagram,
  siMailchimp,
  siMercadopago,
  siMeta,
  siShopee,
  siShopify,
  siWoocommerce,
  siSpotify,
  siTiktok,
  siX,
  siYoutube,
  type SimpleIcon,
} from "simple-icons";

export type IconId = string;

const ICONS: Record<string, SimpleIcon> = {
  meta: siMeta,
  google: siGoogleads,
  ga4: siGoogleanalytics,
  search_console: siGooglesearchconsole,
  instagram: siInstagram,
  facebook: siFacebook,
  tiktok: siTiktok,
  hubspot: siHubspot,
  youtube: siYoutube,
  shopee: siShopee,
  shopify: siShopify,
  woocommerce: siWoocommerce,
  mailchimp: siMailchimp,
  x: siX,
  spotify: siSpotify,
  mercado: siMercadopago,
  planilha: siGooglesheets,
};

/** Marcas fora do pacote: cor e sigla. */
const BADGES: Record<string, { bg: string; fg?: string; text: string }> = {
  linkedin: { bg: "#0A66C2", text: "in" },
  rdstation: { bg: "#1A2F5A", text: "RD" },
  pipedrive: { bg: "#017737", text: "P" },
  kommo: { bg: "#339DC7", text: "K" },
  salesforce: { bg: "#00A1E0", text: "SF" },
  hotmart: { bg: "#F04E23", text: "HM" },
  kiwify: { bg: "#22C55E", text: "KW" },
  nuvemshop: { bg: "#2C3357", text: "NS" },
  eduzz: { bg: "#F59E0B", fg: "#111827", text: "EZ" },
  activecampaign: { bg: "#356AE6", text: "AC" },
  klaviyo: { bg: "#111827", text: "KL" },
  google_business_profile: { bg: "#1A73E8", text: "GMN" },
  rd_station_marketing: { bg: "#00B6F0", text: "RDM" },
  globo: { bg: "#E30613", text: "g" },
  chatgpt: { bg: "#10A37F", text: "AI" },
};

/** Cor do traço das marcas de uma cor só, quando a do pacote não é a que a marca usa hoje. */
const TONE: Record<string, string> = { meta: "#0081FB" };

/**
 * O desenho da marca num quadro de 24x24, nas cores dela, para pôr dentro de um <svg>.
 * Marcas pretas (X, TikTok) seguem a cor do texto, para aparecerem no tema escuro. Devolve null
 * quando a marca não tem desenho (ver BADGES).
 */
export function BrandGlyph({ id }: { id: IconId }) {
  const gradient = useId();
  if (id === "google") {
    // Google Ads: a barra amarela, a azul por cima e o círculo verde
    return (
      <>
        <path d="M12 5.1 4 18.9" fill="none" stroke="#FBBC04" strokeWidth="6" strokeLinecap="round" />
        <path d="M12 5.1 20 18.9" fill="none" stroke="#4285F4" strokeWidth="6" strokeLinecap="round" />
        <circle cx="4" cy="18.9" r="3" fill="#34A853" />
      </>
    );
  }
  if (id === "ga4") {
    // Google Analytics: três barras que sobem, a mais alta no amarelo
    return (
      <>
        <rect x="16.4" y="2" width="5.6" height="20" rx="2.8" fill="#F9AB00" />
        <rect x="9.2" y="9" width="5.6" height="13" rx="2.8" fill="#E37400" />
        <circle cx="4.8" cy="19.2" r="2.8" fill="#E37400" />
      </>
    );
  }
  const icon = ICONS[id];
  if (!icon) return null;
  if (id === "instagram") {
    return (
      <>
        <defs>
          <linearGradient id={gradient} x1="0" y1="1" x2="1" y2="0">
            <stop offset="0" stopColor="#FEDA75" />
            <stop offset="0.25" stopColor="#FA7E1E" />
            <stop offset="0.5" stopColor="#D62976" />
            <stop offset="0.75" stopColor="#962FBF" />
            <stop offset="1" stopColor="#4F5BD5" />
          </linearGradient>
        </defs>
        <path d={icon.path} fill={`url(#${gradient})`} />
      </>
    );
  }
  if (id === "facebook") {
    // o "f" é vazado no traço: o branco por trás fecha a letra
    return (
      <>
        <circle cx="12" cy="12" r="10.5" fill="#fff" />
        <path d={icon.path} fill={`#${icon.hex}`} />
      </>
    );
  }
  if (id === "youtube") {
    return (
      <>
        <path d="M9.5 8.4v7.2l6.4-3.6z" fill="#fff" />
        <path d={icon.path} fill={`#${icon.hex}`} />
      </>
    );
  }
  if (id === "tiktok") {
    // a nota com as duas sombras da marca (ciano e vermelho)
    return (
      <g transform="translate(12 12) scale(0.9) translate(-12 -12)">
        <path d={icon.path} fill="#25F4EE" transform="translate(-0.8 -0.7)" />
        <path d={icon.path} fill="#FE2C55" transform="translate(0.8 0.7)" />
        <path d={icon.path} fill="currentColor" />
      </g>
    );
  }
  return <path d={icon.path} fill={TONE[id] ?? (icon.hex === "000000" ? "currentColor" : `#${icon.hex}`)} />;
}

export function PlatformIcon({ id, size = 36, className = "" }: { id: IconId; size?: number; className?: string }) {
  const box = { width: size, height: size, borderRadius: Math.round(size * 0.26) };
  if (id === "google" || id === "ga4" || ICONS[id]) {
    // o logo ocupa quase a caixa toda (a caixa segue do mesmo tamanho, para nada sair do lugar)
    const logo = Math.round(size * 0.84);
    return (
      <span aria-hidden className={`inline-flex shrink-0 items-center justify-center text-fg ${className}`} style={{ width: size, height: size }}>
        <svg viewBox="0 0 24 24" width={logo} height={logo}>
          <BrandGlyph id={id} />
        </svg>
      </span>
    );
  }
  const badge = BADGES[id];
  if (badge) {
    return (
      <span aria-hidden className={`inline-flex shrink-0 items-center justify-center font-bold ${className}`} style={{ ...box, background: badge.bg, color: badge.fg ?? "#fff", fontSize: size * 0.38 }}>
        {badge.text}
      </span>
    );
  }
  const Fallback = id === "manual" ? Hash : id === "import" ? FileSpreadsheet : Database;
  return (
    <span aria-hidden className={`inline-flex shrink-0 items-center justify-center bg-field text-fg-2 ${className}`} style={box}>
      <Fallback size={size * 0.5} />
    </span>
  );
}
