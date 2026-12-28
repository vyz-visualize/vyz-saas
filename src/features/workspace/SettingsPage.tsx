"use client";

// Configurações: perfil, workspace, marca própria (logo no Storage pelo
// servidor), segurança, equipe, histórico de acessos e atividade do
// workspace. Tudo vem do servidor e grava por Server Actions.
// A página é dividida em abas (Conta, Workspace, Equipe, Atividade) para a pessoa não
// rolar por tudo: a aba aberta fica no # do endereço, então dá para mandar o link dela.

import { AlertTriangle, ArrowRight, LogIn } from "lucide-react";
import Link from "next/link";
import { useState, useSyncExternalStore, useTransition, type ReactNode } from "react";

import { LockBadge, PageHeader, Tabs, TextField } from "@/components/ui/kit";
import { btn } from "@/components/ui/styles";
import { useToast } from "@/components/ui/Toast";
import { ChangePasswordForm, SignOutEverywhereButton } from "@/features/auth/AccountSecurity";
import { formatPhone } from "@/features/checkout/phone";
import { relativeTime } from "@/features/integrations/sync-label";
import { updateProfile, updateWorkspace } from "@/server/workspace/actions";
import type { AccessEvent, ActivityItem, SettingsData } from "./dto";
import { WhiteLabelStudio } from "./WhiteLabelStudio";
import { hasRole, ROLE_LABEL } from "./session";
import { TeamSection } from "./TeamSection";
import { useWorkspaceSession } from "./WorkspaceProvider";
import { Paywall } from "@/components/ui/Paywall";
import { McpSettingsPanel } from "@/features/mcp/McpSettingsPanel";
import type { McpTokenDTO } from "@/server/mcp/actions";

type Notify = (msg: string) => void;

function Section({ id, title, aside, text, children }: { id: string; title: string; aside?: ReactNode; text?: ReactNode; children: ReactNode }) {
  return (
    <section className="space-y-5 rounded-card border border-line bg-card p-5 sm:p-6" aria-labelledby={id}>
      <div>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 id={id} className="text-[16.5px] font-semibold tracking-[-0.015em]">
            {title}
          </h2>
          {aside}
        </div>
        {text && <p className="mt-1 max-w-2xl text-[13.5px] leading-relaxed text-fg-2">{text}</p>}
      </div>
      {children}
    </section>
  );
}

// ---- abas (no # do endereço) ---------------------------------------------------------------

const TAB_IDS = ["conta", "workspace", "equipe", "mcp", "atividade"] as const;
type TabId = (typeof TAB_IDS)[number];
/** Âncoras antigas das seções levam à aba onde a seção mora. */
const LEGACY_HASH: Record<string, TabId> = { "h-perfil": "conta", "h-seguranca": "conta", "h-acessos": "conta", "h-ws": "workspace", "h-marca": "workspace", "h-whatsapp": "workspace", "h-equipe": "equipe", "h-atividade": "atividade" };

function subscribeHash(cb: () => void) {
  window.addEventListener("hashchange", cb);
  return () => window.removeEventListener("hashchange", cb);
}

function useHashTab(allowed: readonly TabId[]): [TabId, (t: TabId) => void] {
  const hash = useSyncExternalStore(
    subscribeHash,
    () => window.location.hash.slice(1),
    () => "",
  );
  const wanted = (TAB_IDS as readonly string[]).includes(hash) ? (hash as TabId) : LEGACY_HASH[hash];
  const tab = wanted && allowed.includes(wanted) ? wanted : allowed[0];
  const set = (t: TabId) => {
    window.history.replaceState(null, "", `#${t}`);
    window.dispatchEvent(new HashChangeEvent("hashchange"));
  };
  return [tab, set];
}

function ErrorLine({ children }: { children: ReactNode }) {
  return (
    <p role="alert" className="text-[13px] text-error-fg">
      {children}
    </p>
  );
}

// ---- perfil e workspace -----------------------------------------------------------------

function ProfileForm({ profile, notify }: { profile: SettingsData["profile"]; notify: Notify }) {
  const [fullName, setFullName] = useState(profile.fullName);
  const [phone, setPhone] = useState(profile.phone ? formatPhone(profile.phone) : "");
  const [errors, setErrors] = useState<{ fullName?: string; phone?: string; form?: string }>({});
  const [pending, start] = useTransition();
  const dirty = fullName !== profile.fullName || phone !== (profile.phone ? formatPhone(profile.phone) : "");
  const save = () =>
    start(async () => {
      const res = await updateProfile({ fullName, phone });
      if (!res.ok) return setErrors(res.error.fields ?? { form: res.error.message });
      setErrors({});
      notify("Perfil salvo.");
    });
  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        save();
      }}
    >
      <div className="grid max-w-2xl gap-4 sm:grid-cols-2">
        <TextField label="Seu nome" value={fullName} onChange={setFullName} error={errors.fullName} />
        <TextField label="WhatsApp" value={phone} onChange={(v) => setPhone(formatPhone(v))} inputMode="tel" placeholder="(71) 99999-9999" error={errors.phone} hint="Opcional. Para avisos da conta." />
        <div className="sm:col-span-2">
          <TextField label="E-mail" value={profile.email} onChange={() => {}} disabled hint="O e-mail de acesso não muda por aqui." />
        </div>
      </div>
      {errors.form && <ErrorLine>{errors.form}</ErrorLine>}
      <button type="submit" className={`${btn.small} max-sm:h-11 max-sm:w-full`} disabled={!dirty || pending}>
        {pending ? "Salvando…" : "Salvar perfil"}
      </button>
    </form>
  );
}

function WorkspaceForm({ canEdit, notify }: { canEdit: boolean; notify: Notify }) {
  const { workspace } = useWorkspaceSession();
  const [name, setName] = useState(workspace.name);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const save = () =>
    start(async () => {
      const res = await updateWorkspace({ name });
      if (!res.ok) return setError(res.error.message);
      setError(null);
      notify("Organização salva.");
    });
  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        save();
      }}
    >
      <div className="max-w-md">
        <TextField label="Nome da organização" value={name} onChange={setName} disabled={!canEdit} hint={canEdit ? "Aparece no menu e nos convites." : "Só admins mudam o nome."} error={error} />
      </div>
      {canEdit && (
        <button type="submit" className={`${btn.small} max-sm:h-11 max-sm:w-full`} disabled={pending || !name.trim() || name.trim() === workspace.name}>
          {pending ? "Salvando…" : "Salvar"}
        </button>
      )}
    </form>
  );
}

// ---- histórico ------------------------------------------------------------------------------

function When({ at, now, timeZone }: { at: string; now: string; timeZone: string }) {
  // montado parte a parte: o dateStyle muda entre o servidor (Node) e o Safari ("13/11/2026, 11:57" × sem vírgula)
  const parts = new Intl.DateTimeFormat("en-GB", { timeZone, day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(new Date(at));
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
  const full = `${get("day")}/${get("month")}/${get("year")} às ${get("hour")}:${get("minute")}`;
  return (
    <time dateTime={at} title={full} className="shrink-0 text-[12px] text-fg-2 tnum">
      {relativeTime(at, now, timeZone)}
    </time>
  );
}

/** Listas longas: 5 linhas por vez, com "Ver mais" e "Ver menos". */
const PAGE = 5;
function usePaged<T>(items: readonly T[]) {
  const [shown, setShown] = useState(PAGE);
  const rest = items.length - shown;
  const more =
    items.length > PAGE ? (
      <div className="flex items-center justify-between gap-3 border-t border-line pt-2.5 text-[13px]" data-paged>
        <span className="text-fg-2 tnum">
          {Math.min(shown, items.length)} de {items.length}
        </span>
        {rest > 0 ? (
          <button type="button" onClick={() => setShown((n) => n + PAGE)} className="font-semibold text-fg underline-offset-4 hover:underline">
            Ver mais ({Math.min(PAGE, rest)})
          </button>
        ) : (
          <button type="button" onClick={() => setShown(PAGE)} className="font-semibold text-fg underline-offset-4 hover:underline">
            Ver menos
          </button>
        )}
      </div>
    ) : null;
  return { visible: items.slice(0, shown), more };
}

function AccessList({ items, now, timeZone }: { items: AccessEvent[]; now: string; timeZone: string }) {
  const { visible, more } = usePaged(items);
  if (!items.length) return <p className="text-[13.5px] text-fg-2">Nenhum acesso registrado ainda.</p>;
  return (
    <>
    <ul className="divide-y divide-line">
      {visible.map((e) => (
        <li key={e.id} className="flex items-start justify-between gap-3 py-2.5 text-[13.5px]">
          <span className="flex min-w-0 gap-2.5">
            {e.tone === "warn" ? <AlertTriangle size={15} aria-hidden className="mt-0.5 shrink-0 text-error-fg" /> : <LogIn size={15} aria-hidden className="mt-0.5 shrink-0 text-fg-2" />}
            <span className="min-w-0">
              <span className={`block ${e.tone === "warn" ? "text-error-fg" : ""}`}>{e.label}</span>
              <span className="block truncate text-[12px] text-fg-2">
                {e.device}
                {e.ip ? ` · IP ${e.ip}` : ""}
              </span>
            </span>
          </span>
          <When at={e.at} now={now} timeZone={timeZone} />
        </li>
      ))}
    </ul>
    {more}
    </>
  );
}

function ActivityList({ items, now, timeZone }: { items: ActivityItem[]; now: string; timeZone: string }) {
  const { visible, more } = usePaged(items);
  if (!items.length) return <p className="text-[13.5px] text-fg-2">Nada registrado ainda.</p>;
  return (
    <>
    <ul className="divide-y divide-line">
      {visible.map((a) => (
        <li key={a.id} className="flex items-start justify-between gap-3 py-2.5 text-[13.5px]">
          <span className="min-w-0">
            <span className={`block ${a.tone === "warn" ? "text-error-fg" : ""}`}>{a.label}</span>
            <span className="block text-[12px] text-fg-2">{a.actorName ?? "Sistema"}</span>
          </span>
          <When at={a.at} now={now} timeZone={timeZone} />
        </li>
      ))}
    </ul>
    {more}
    </>
  );
}

// ---- página ---------------------------------------------------------------------------------

export function SettingsPage({ data, mcpTokens = [] }: { data: SettingsData; mcpTokens?: McpTokenDTO[] }) {
  const { workspace, role, access, user } = useWorkspaceSession();
  const toast = useToast();
  const admin = hasRole(role, "admin");
  const white = !!access.entitlements?.whiteLabel && access.hasAccess;
  const tz = workspace.timezone;
  const tabs: { value: TabId; label: string }[] = [
    { value: "conta", label: "Conta" },
    { value: "workspace", label: "Organização" },
    { value: "equipe", label: `Equipe · ${data.team.length}` },
    ...(admin ? [{ value: "mcp" as const, label: "Servidor MCP" }] : []),
    ...(data.activity ? [{ value: "atividade" as const, label: "Atividade" }] : []),
  ];
  const [tab, setTab] = useHashTab(tabs.map((t) => t.value));
  const name = data.profile.fullName || user.fullName || data.profile.email;

  return (
    <div className="space-y-6">
      <PageHeader title="Configurações" text={`${workspace.name} · você é ${ROLE_LABEL[role].toLowerCase()} desta organização.`} />

      <Tabs label="Seções das configurações" items={tabs} value={tab} onChange={setTab} />

      {tab === "conta" && (
        <div className="space-y-4" role="tabpanel" aria-label="Conta">
          <Section id="h-perfil" title="Perfil" text="Como você aparece para a equipe e onde chegam os avisos da conta.">
            <div className="flex items-center gap-3">
              <span aria-hidden className="inline-flex size-12 shrink-0 items-center justify-center rounded-full bg-accent-soft text-[15px] font-bold text-accent">
                {name
                  .split(/\s+/)
                  .filter(Boolean)
                  .slice(0, 2)
                  .map((w) => w[0]?.toUpperCase())
                  .join("") || "V"}
              </span>
              <span className="min-w-0">
                <span className="block truncate text-[15px] font-semibold">{name}</span>
                <span className="block truncate text-[13px] text-fg-2">{data.profile.email}</span>
              </span>
            </div>
            <ProfileForm profile={data.profile} notify={toast.show} />
          </Section>

          <Section id="h-seguranca" title="Segurança" text="Trocar a senha pede a senha atual. Os outros aparelhos saem da conta.">
            <ChangePasswordForm />
            <div className="flex flex-col gap-3 border-t border-line pt-5 sm:flex-row sm:items-center sm:justify-between">
              <p className="text-[14px] text-fg-2">Esqueceu um aparelho logado? Saia de todos, inclusive deste.</p>
              <SignOutEverywhereButton className="shrink-0" />
            </div>
          </Section>

          <Section id="h-acessos" title="Seus acessos" text="Entradas, saídas e trocas de senha da sua conta, com o aparelho e o IP.">
            <AccessList items={data.access} now={data.now} timeZone={tz} />
          </Section>
        </div>
      )}

      {tab === "workspace" && (
        <div className="space-y-4" role="tabpanel" aria-label="Organização">
          <Section id="h-ws" title="Organização" text="O espaço onde ficam os workspaces, as contas e os dashboards da equipe.">
            <WorkspaceForm canEdit={admin} notify={toast.show} />
          </Section>

          <Section id="h-marca" title="White-label e Marca" text="Configure o nome, o logo e a cor da sua agência. Incluso em todos os planos pagos desde o Básico.">
            {access.hasAccess ? (
              <WhiteLabelStudio canEdit={admin} canHideVyz={white} notify={toast.show} />
            ) : (
              <Paywall current={null} required="base" feature="White-label (sua marca)" text="Com qualquer plano pago ativo, você personaliza nome, logo, cor e pode ocultar a marca Vyzualize.">
                <WhiteLabelStudio canEdit={false} canHideVyz={false} notify={toast.show} />
              </Paywall>
            )}
          </Section>

          <Section
            id="h-whatsapp"
            title="Relatórios no WhatsApp"
            aside={!access.entitlements?.whatsappReports && <LockBadge label="Básico" />}
            text="Envie resumos e alertas pelo número oficial da VYZ para você, sua equipe ou clientes, com blocos personalizáveis. Responda PARAR para não receber mais."
          >
            <Link href="/painel/whatsapp" className={`${btn.small} max-sm:h-11 max-sm:w-full`}>
              Configurar WhatsApp <ArrowRight size={15} aria-hidden />
            </Link>
          </Section>
        </div>
      )}

      {tab === "equipe" && (
        <div role="tabpanel" aria-label="Equipe">
          <Section id="h-equipe" title="Equipe" text={admin ? "Convide por e-mail, escolha o papel de cada pessoa e tire quem não precisa mais de acesso." : undefined}>
            <TeamSection data={data} role={role} timeZone={tz} notify={toast.show} />
          </Section>
        </div>
      )}

      {tab === "mcp" && admin && (
        <div role="tabpanel" aria-label="Servidor MCP">
          <McpSettingsPanel initialTokens={mcpTokens} />
        </div>
      )}

      {tab === "atividade" && data.activity && (
        <div role="tabpanel" aria-label="Atividade">
          <Section id="h-atividade" title="Atividade da organização" text="O que a equipe e o sistema fizeram aqui: cobrança, conexões, dashboards e mudanças de dados.">
            <ActivityList items={data.activity} now={data.now} timeZone={tz} />
          </Section>
        </div>
      )}
      {toast.node}
    </div>
  );
}
