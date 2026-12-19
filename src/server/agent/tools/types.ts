import "server-only";

import type { z } from "zod";
import type { DB } from "@/server/supabase/server";

/** Contexto confiável montado pelo servidor (nunca vem do modelo). */
export type ToolContext = {
  db: DB;
  workspaceId: string;
  userId: string;
  timezone: string;
  /** Data local YYYY-MM-DD no fuso do workspace. */
  today: string;
  projectId?: string | null;
  dashboardId?: string | null;
  hideSpend?: boolean;
};

export type AgentTool<TInput = unknown> = {
  name: string;
  description: string;
  inputSchema: z.ZodType<TInput>;
  jsonSchema: {
    type: "object";
    properties: Record<string, unknown>;
    required?: string[];
  };
  run: (input: TInput, ctx: ToolContext) => Promise<unknown>;
};
