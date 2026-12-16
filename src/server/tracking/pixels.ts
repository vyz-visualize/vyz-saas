import "server-only";

// Camada A da verificação de rastreamento: lê na Meta, com o token de cada conexão, os pixels das
// contas Meta ligadas (adspixels) e a qualidade de cada um (dataset_quality), e roda as regras de
// pixel-rules.ts. Só leitura na Meta; grava só em tracking_alerts (via check.ts).
//
// Permissões: tudo aqui responde com ads_read + business_management (as que o VYZ já pede).
// O /{pixel}/stats (volume por dia, regras A2 e A3) precisa de ads_management: não é chamado
// (config.ts, STATS_RULES).
//
// Sem acesso ao conjunto de dados (dataset_quality com erro de permissão, como o #270, ou vazio):
// a verificação busca os conjuntos ativos da conta que otimizam pelo pixel (promoted_object) e,
// se houver, abre a informação A0_no_access ("peça acesso ao dono do BM").

import { evaluatePixel, DATASET_QUALITY_FIELDS, parseDatasetQuality, type PixelSnapshot } from "@/features/tracking/pixel-rules";
import type { FiredAlert } from "@/features/tracking/rules";
import { metaAuthParams } from "@/server/integrations/meta-auth";
import { fetchJson } from "@/server/integrations/providers/http";
import { ProviderError } from "@/server/integrations/providers/types";
import { getValidAccessToken } from "@/server/integrations/tokens";
import { fromPostgrest } from "@/server/supabase/errors";
import type { DB } from "@/server/supabase/server";

const GRAPH = "https://graph.facebook.com/v26.0";
const TIMEOUT_MS = 20_000;
const PIXEL_FIELDS = "id,name,last_fired_time,is_unavailable,owner_business{id,name}";

type RawPixel = { id: string; name?: string; last_fired_time?: string; is_unavailable?: boolean; owner_business?: { name?: string } };
type RawAdSet = { id: string; name?: string; promoted_object?: { pixel_id?: string } };

export type PixelCheck = {
  fired: FiredAlert[];
  /** Contas olhadas por inteiro (os alertas A abertos delas podem ser resolvidos). */
  checked: string[];
  pixels: number;
  /** Contas puladas (token inválido, Meta fora do ar): os alertas delas ficam como estão. */
  skipped: number;
};

async function graph<T>(path: string, token: string, params: Record<string, string> = {}): Promise<T> {
  const u = new URL(`${GRAPH}/${path}`);
  for (const [k, v] of Object.entries({ ...params, ...metaAuthParams(token) })) u.searchParams.set(k, v);
  return fetchJson<T>(u, { label: "Meta rastreamento", timeoutMs: TIMEOUT_MS });
}

/** Erro de permissão da Meta (4xx que não é limite de uso): "sem acesso", não falha. */
const isDenied = (err: unknown) => err instanceof ProviderError && err.status != null && err.status >= 400 && err.status < 500 && err.status !== 429;

/** Os conjuntos ativos da conta, por pixel otimizado (para o estado "sem acesso"). */
async function activeAdSetsByPixel(act: string, token: string): Promise<Map<string, { id: string; name: string }[]>> {
  const out = new Map<string, { id: string; name: string }[]>();
  const page = await graph<{ data?: RawAdSet[] }>(`${act}/adsets`, token, {
    fields: "id,name,promoted_object",
    effective_status: JSON.stringify(["ACTIVE"]),
    limit: "200",
  });
  for (const s of page.data ?? []) {
    const pixel = s.promoted_object?.pixel_id;
    if (!pixel) continue;
    out.set(pixel, [...(out.get(pixel) ?? []), { id: s.id, name: s.name ?? s.id }]);
  }
  return out;
}

/**
 * Os pixels das contas Meta reais de uma organização (as de demonstração ficam de fora). Um pixel
 * compartilhado entre duas contas da organização é avaliado uma vez, na primeira conta.
 */
export async function checkWorkspacePixels(workspaceId: string, opts: { db: DB; now: Date; today: string }): Promise<PixelCheck> {
  const { db, now, today } = opts;
  const { data: accounts, error } = await db
    .from("ad_accounts")
    .select("id, external_id, connection_id, connections!inner(is_mock, status, external_user_name)")
    .eq("workspace_id", workspaceId)
    .eq("platform_id", "meta")
    .eq("is_enabled", true)
    .not("connection_id", "is", null)
    .order("name");
  if (error) throw fromPostgrest(error);

  const result: PixelCheck = { fired: [], checked: [], pixels: 0, skipped: 0 };
  const tokens = new Map<string, string | null>();
  const seenPixels = new Set<string>();

  for (const a of accounts ?? []) {
    const conn = Array.isArray(a.connections) ? a.connections[0] : a.connections;
    if (!conn || conn.is_mock || !a.connection_id) continue;
    if (conn.status !== "active") {
      result.skipped++;
      continue;
    }
    if (!tokens.has(a.connection_id)) tokens.set(a.connection_id, await getValidAccessToken(a.connection_id).catch(() => null));
    const token = tokens.get(a.connection_id);
    if (!token) {
      result.skipped++;
      continue;
    }
    const act = a.external_id.startsWith("act_") ? a.external_id : `act_${a.external_id}`;

    try {
      const { data: pixels } = await graph<{ data?: RawPixel[] }>(`${act}/adspixels`, token, { fields: PIXEL_FIELDS, limit: "50" });
      let adSets: Map<string, { id: string; name: string }[]> | null = null;
      for (const px of pixels ?? []) {
        if (seenPixels.has(px.id)) continue;
        seenPixels.add(px.id);
        result.pixels++;

        let events = null;
        try {
          events = parseDatasetQuality(await graph(`dataset_quality`, token, { dataset_id: px.id, fields: DATASET_QUALITY_FIELDS }));
        } catch (err) {
          if (!isDenied(err)) throw err;
        }
        const snapshot: PixelSnapshot = {
          accountId: a.id,
          pixelId: px.id,
          pixelName: px.name ?? px.id,
          lastFiredTime: px.last_fired_time ?? null,
          access: events ? "full" : "none",
          connectedPerson: conn.external_user_name ?? null,
          ownerBusiness: px.owner_business?.name ?? null,
          events: events ?? [],
        };
        if (!events) {
          adSets ??= await activeAdSetsByPixel(act, token);
          snapshot.optimizingAdSets = adSets.get(px.id) ?? [];
        }
        result.fired.push(...evaluatePixel(snapshot, now, today));
      }
      result.checked.push(a.id);
    } catch (err) {
      // conta sem resposta (token recusado, Meta fora do ar): os alertas abertos dela ficam
      result.skipped++;
      console.error("[vyz] rastreamento: pixels não lidos", a.id, err instanceof Error ? err.message : err);
    }
  }
  return result;
}
