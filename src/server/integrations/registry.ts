import "server-only";

// Registro centralizado no servidor para despacho modular de sincronização de mídia paga
// e introspecção de provedores. Novos conectores de mídia paga entram aqui em 1 entrada,
// sem precisar espalhar if/switch por src/server/sync/source.ts.

import type { AccountDataset, SyncPlatform } from "@/features/sync/dataset";
import type { SyncRange } from "@/features/sync/dates";
import { fetchGoogleDataset } from "@/server/sync/live/google";
import { fetchLinkedInDataset } from "@/server/sync/live/linkedin";
import { fetchMetaDataset } from "@/server/sync/live/meta";
import { fetchTikTokDataset } from "@/server/sync/live/tiktok";
import type { SyncAccount, SyncSource } from "@/server/sync/source";

export type AdSyncHandler = (
  account: SyncAccount & { platform: SyncPlatform },
  range: SyncRange,
  opts?: Parameters<SyncSource["fetch"]>[2],
) => Promise<AccountDataset>;

export const AD_SYNC_HANDLERS: Record<SyncPlatform, AdSyncHandler> = {
  meta: (account, range, opts) =>
    fetchMetaDataset(account, range, { breakdowns: opts?.breakdowns, adRange: opts?.adRange }),
  google: (account, range) => fetchGoogleDataset(account, range),
  tiktok: (account, range) => fetchTikTokDataset(account, range),
  linkedin: (account, range) => fetchLinkedInDataset(account, range),
};

export function getAdSyncHandler(platform: string): AdSyncHandler | null {
  return (AD_SYNC_HANDLERS as Record<string, AdSyncHandler | undefined>)[platform] ?? null;
}
