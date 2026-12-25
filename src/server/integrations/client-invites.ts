import "server-only";

// Gestão e abertura dos Links de Conexão para o Cliente (/conectar/[token]).
// Apenas o sha256 do token é salvo no banco; o acesso público valida o hash com
// service_role + rate limit, exibe a marca white-label da agência e permite ao
// cliente conectar via OAuth ou token sem login no Vyzualize.

import {
  CLIENT_INVITE_TTL_DAYS,
  clientInviteStatus,
  isClientInviteToken,
  type ClientInviteStatus,
} from "@/features/integrations/client-invite";
import { pkceChallenge, randomToken, sha256Hex } from "@/features/integrations/oauth";
import { isProviderId, PROVIDER_IDS, type ProviderId } from "@/features/integrations/providers";
import { tokenGuide } from "@/features/integrations/token-connect";
import { publicAssetUrl } from "@/lib/supabase/storage";
import { logActivity } from "@/server/history/log";
import { appOrigin, requestContext } from "@/server/http/request";
import { hitRateLimit } from "@/server/security/rate-limit";
import type { PublicBrand } from "@/server/share/public";
import { createAdminSupabase } from "@/server/supabase/admin";
import { appError } from "@/server/supabase/errors";
import { callbackUri, connectClock, saveConnection } from "./flow";
import { getProvider, isProviderConfigured, ProviderError } from "./providers";
import { checkToken } from "./token-flow";

type InviteRow = {
  id: string;
  workspace_id: string;
  project_id: string;
  token_hash: string;
  allowed_providers: string[];
  client_name: string;
  expires_at: string;
  used_at: string | null;
  revoked_at: string | null;
  created_by: string;
  created_at: string;
};

export type ClientInviteSummary = {
  id: string;
  projectId: string;
  projectName: string;
  clientName: string;
  allowedProviders: ProviderId[];
  status: ClientInviteStatus;
  expiresAt: string;
  usedAt: string | null;
  revokedAt: string | null;
  createdAt: string;
};

export type PublicClientInvite =
  | {
      kind: "ok";
      inviteId: string;
      workspaceId: string;
      projectId: string;
      clientName: string;
      expiresAt: string;
      allowedProviders: ProviderId[];
      loginReady: ProviderId[];
      tokenReady: ProviderId[];
      connectedProviders: ProviderId[];
      brand: PublicBrand;
    }
  | { kind: "invalid" | "expired" | "revoked" | "unavailable" | "rate_limited" };

function invitesTable(admin: ReturnType<typeof createAdminSupabase>) {
  // Tabela criada na migration 20261225210000_client_connection_invites.sql
  return (admin as unknown as {
    from: (table: "client_connection_invites") => {
      select: (cols: string) => {
        eq: (k: string, v: string) => {
          maybeSingle: () => Promise<{ data: InviteRow | null; error: { message: string } | null }>;
          order: (col: string, opts: { ascending: boolean }) => {
            limit: (n: number) => Promise<{ data: InviteRow[] | null; error: { message: string } | null }>;
          };
        };
      };
      insert: (row: Record<string, unknown>) => {
        select: (cols: string) => {
          single: () => Promise<{ data: InviteRow | null; error: { message: string } | null }>;
        };
      };
      update: (vals: Record<string, unknown>) => {
        eq: (k: string, v: string) => {
          eq: (k2: string, v2: string) => {
            is: (k3: string, v3: null) => Promise<{ error: { message: string } | null }>;
          };
        };
      };
    };
  }).from("client_connection_invites");
}

export async function createClientInvite(input: {
  workspaceId: string;
  userId: string;
  projectId: string;
  clientName: string;
  allowedProviders: ProviderId[];
  ttlDays?: number;
}): Promise<{ id: string; url: string; token: string; expiresAt: string }> {
  const admin = createAdminSupabase({ actorId: input.userId });

  // Confirma que o projeto pertence ao workspace
  const { data: project, error: projErr } = await admin
    .from("projects")
    .select("id, name")
    .eq("id", input.projectId)
    .eq("workspace_id", input.workspaceId)
    .maybeSingle();
  if (projErr || !project) throw appError("not_found", "Cliente/projeto não encontrado nesta organização.");

  const token = randomToken();
  const tokenHash = await sha256Hex(token);
  const ttl = Math.min(Math.max(input.ttlDays ?? CLIENT_INVITE_TTL_DAYS, 1), 30);
  const expiresAt = new Date(Date.now() + ttl * 24 * 60 * 60 * 1000).toISOString();

  const { data, error } = await invitesTable(admin)
    .insert({
      workspace_id: input.workspaceId,
      project_id: input.projectId,
      token_hash: tokenHash,
      allowed_providers: input.allowedProviders,
      client_name: input.clientName.trim().slice(0, 140) || project.name,
      expires_at: expiresAt,
      created_by: input.userId,
    })
    .select("id, expires_at")
    .single();
  if (error || !data) throw appError("unknown", "Não foi possível gerar o link de conexão agora.");

  const origin = await appOrigin();
  const url = `${origin}/conectar/${token}`;
  await logActivity({
    workspaceId: input.workspaceId,
    actorId: input.userId,
    event: "integration.connect_started",
    entityType: "project",
    entityId: input.projectId,
    metadata: { kind: "client_invite_created", invite_id: data.id, providers: input.allowedProviders },
  });
  return { id: data.id, url, token, expiresAt: data.expires_at };
}

export async function listClientInvites(workspaceId: string): Promise<ClientInviteSummary[]> {
  const admin = createAdminSupabase();
  const [invRes, projRes] = await Promise.all([
    invitesTable(admin)
      .select("id, workspace_id, project_id, allowed_providers, client_name, expires_at, used_at, revoked_at, created_by, created_at")
      .eq("workspace_id", workspaceId)
      .order("created_at", { ascending: false })
      .limit(30),
    admin.from("projects").select("id, name").eq("workspace_id", workspaceId),
  ]);
  if (invRes.error) {
    console.warn("[vyz] listClientInvites:", invRes.error.message);
    return [];
  }
  const projectNames = new Map((projRes.data ?? []).map((p) => [p.id, p.name]));
  const now = new Date();
  return (invRes.data ?? []).map((row) => ({
    id: row.id,
    projectId: row.project_id,
    projectName: projectNames.get(row.project_id) ?? row.client_name,
    clientName: row.client_name,
    allowedProviders: row.allowed_providers.filter(isProviderId),
    status: clientInviteStatus({ revokedAt: row.revoked_at, expiresAt: row.expires_at }, now),
    expiresAt: row.expires_at,
    usedAt: row.used_at,
    revokedAt: row.revoked_at,
    createdAt: row.created_at,
  }));
}

export async function revokeClientInvite(workspaceId: string, inviteId: string, userId: string): Promise<void> {
  const admin = createAdminSupabase({ actorId: userId });
  const { error } = await invitesTable(admin)
    .update({ revoked_at: new Date().toISOString() })
    .eq("id", inviteId)
    .eq("workspace_id", workspaceId)
    .is("revoked_at", null);
  if (error) throw appError("unknown", "Não foi possível revogar o link agora.");
}

export async function openClientInvite(token: string): Promise<PublicClientInvite> {
  const { ip } = await requestContext();
  if (!(await hitRateLimit("client_invite_ip", ip))) return { kind: "rate_limited" };
  if (!isClientInviteToken(token)) return { kind: "invalid" };

  const admin = createAdminSupabase();
  const tokenHash = await sha256Hex(token);
  const { data: invite, error } = await invitesTable(admin)
    .select("id, workspace_id, project_id, allowed_providers, client_name, expires_at, used_at, revoked_at, created_by, created_at")
    .eq("token_hash", tokenHash)
    .maybeSingle();

  if (error) {
    console.error("[vyz] openClientInvite:", error.message);
    return { kind: "unavailable" };
  }
  if (!invite) return { kind: "invalid" };

  const st = clientInviteStatus({ revokedAt: invite.revoked_at, expiresAt: invite.expires_at }, new Date());
  if (st !== "active") return { kind: st };

  const [wsRes, accessRes, projRes, accRes] = await Promise.all([
    admin.from("workspaces").select("name, brand_color, brand_logo_path").eq("id", invite.workspace_id).maybeSingle(),
    admin.from("workspace_access").select("has_access, hide_vyz_brand_effective").eq("workspace_id", invite.workspace_id).maybeSingle(),
    admin.from("projects").select("logo_path").eq("id", invite.project_id).eq("workspace_id", invite.workspace_id).maybeSingle(),
    admin.from("ad_accounts").select("platform_id, connection:connections!ad_accounts_workspace_id_connection_id_fkey(provider, status)").eq("workspace_id", invite.workspace_id).eq("project_id", invite.project_id),
  ]);

  if (!accessRes.data?.has_access) return { kind: "unavailable" };

  const allowedProviders = invite.allowed_providers.filter(isProviderId);
  const connectedSet = new Set<ProviderId>();
  for (const row of accRes.data ?? []) {
    const conn = row.connection as unknown as { provider?: string; status?: string } | null;
    if (conn?.status === "active" && conn.provider && isProviderId(conn.provider)) {
      connectedSet.add(conn.provider);
    }
  }

  const brand: PublicBrand = {
    name: wsRes.data?.name ?? null,
    color: wsRes.data?.brand_color ?? null,
    logoUrl: publicAssetUrl(wsRes.data?.brand_logo_path ?? projRes.data?.logo_path),
    hideVyz: !!accessRes.data.hide_vyz_brand_effective,
  };

  return {
    kind: "ok",
    inviteId: invite.id,
    workspaceId: invite.workspace_id,
    projectId: invite.project_id,
    clientName: invite.client_name,
    expiresAt: invite.expires_at,
    allowedProviders,
    loginReady: PROVIDER_IDS.filter((p) => allowedProviders.includes(p) && isProviderConfigured(p)),
    tokenReady: PROVIDER_IDS.filter((p) => allowedProviders.includes(p) && Boolean(tokenGuide(p))),
    connectedProviders: [...connectedSet],
    brand,
  };
}

export async function startClientInviteOAuth(token: string, provider: ProviderId): Promise<URL> {
  const origin = await appOrigin();
  const back = `/conectar/${token}`;
  const fail = (erro: string) => new URL(`${back}?erro=${encodeURIComponent(erro)}&provedor=${provider}`, origin);

  const { ip, forwardHeaders } = await requestContext();
  if (!(await hitRateLimit("client_invite_ip", ip))) return fail("muitas_tentativas");
  if (!isClientInviteToken(token)) return fail("estado_invalido");

  const admin = createAdminSupabase({ forwardHeaders });
  const tokenHash = await sha256Hex(token);
  const { data: invite } = await invitesTable(admin)
    .select("id, workspace_id, project_id, allowed_providers, client_name, expires_at, used_at, revoked_at, created_by, created_at")
    .eq("token_hash", tokenHash)
    .maybeSingle();

  if (!invite) return fail("estado_invalido");
  if (clientInviteStatus({ revokedAt: invite.revoked_at, expiresAt: invite.expires_at }) !== "active") {
    return fail("estado_expirado");
  }
  if (!invite.allowed_providers.includes(provider)) return fail("permissao");

  const oauth = getProvider(provider);
  const state = randomToken();
  const verifier = oauth.usesPkce ? randomToken() : null;
  let target: string;
  try {
    target = oauth.authorizeUrl({
      state,
      codeChallenge: verifier ? await pkceChallenge(verifier) : undefined,
      redirectUri: callbackUri(origin, provider),
    });
  } catch (err) {
    if (err instanceof ProviderError) return fail(err.code);
    throw err;
  }

  const { error } = await (admin.from("oauth_states") as unknown as {
    insert: (v: Record<string, unknown>) => Promise<{ error: { message: string } | null }>;
  }).insert({
    state_hash: await sha256Hex(state),
    workspace_id: invite.workspace_id,
    user_id: invite.created_by,
    provider,
    code_verifier: verifier,
    redirect_path: back,
    client_invite_id: invite.id,
    project_id: invite.project_id,
  });
  if (error) {
    console.error("[vyz] oauth_states (client invite)", error.message);
    return fail("indisponivel");
  }

  return new URL(target);
}

export async function submitClientInviteToken(input: {
  token: string;
  provider: ProviderId;
  fields: Record<string, string>;
}): Promise<{ accountsCount: number }> {
  const { ip, forwardHeaders } = await requestContext();
  if (!(await hitRateLimit("client_invite_ip", ip))) {
    throw appError("rate_limited", "Muitas tentativas. Aguarde um minuto e tente novamente.");
  }
  if (!isClientInviteToken(input.token)) throw appError("not_found", "Link de conexão inválido.");

  const admin = createAdminSupabase({ forwardHeaders });
  const tokenHash = await sha256Hex(input.token);
  const { data: invite } = await invitesTable(admin)
    .select("id, workspace_id, project_id, allowed_providers, client_name, expires_at, used_at, revoked_at, created_by, created_at")
    .eq("token_hash", tokenHash)
    .maybeSingle();

  if (!invite) throw appError("not_found", "Link de conexão inválido.");
  if (clientInviteStatus({ revokedAt: invite.revoked_at, expiresAt: invite.expires_at }) !== "active") {
    throw appError("forbidden", "Este link expirou ou foi revogado. Peça um novo para a agência.");
  }
  if (!invite.allowed_providers.includes(input.provider)) {
    throw appError("forbidden", "Esta plataforma não foi habilitada neste link.");
  }

  const checked = await checkToken(input.provider, input.fields);
  const connectStartedAt = connectClock();
  await saveConnection({
    admin,
    workspaceId: invite.workspace_id,
    userId: invite.created_by,
    provider: input.provider,
    isMock: false,
    tokens: checked.tokens,
    profile: checked.profile,
    accounts: checked.accounts,
    connectStartedAt,
    projectId: invite.project_id,
    log: (event, metadata, entityId) =>
      logActivity({
        workspaceId: invite.workspace_id,
        actorId: invite.created_by,
        event,
        entityType: entityId ? "connection" : undefined,
        entityId,
        metadata: { provider: input.provider, via_client_invite: true, client_invite_id: invite.id, ...metadata },
      }),
  });

  await (admin as unknown as {
    from: (t: string) => { update: (v: Record<string, unknown>) => { eq: (k: string, val: string) => Promise<unknown> } };
  })
    .from("client_connection_invites")
    .update({ used_at: new Date().toISOString() })
    .eq("id", invite.id);

  return { accountsCount: checked.accounts.length };
}
