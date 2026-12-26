"use server";

import { revalidatePath } from "next/cache";
import { authorize } from "@/server/auth/workspace";
import { logActivity } from "@/server/history/log";
import { createServerSupabase } from "@/server/supabase/server";
import type { AnnotationCategory, DashboardAnnotationDTO, DashboardGoalDTO, GoalMetricId, GoalPeriod } from "@/features/portal/logic";

export async function createDashboardAnnotation(input: {
  dashboardId: string;
  eventDate: string;
  title: string;
  note?: string;
  category: AnnotationCategory;
  visibleToClient: boolean;
}): Promise<{ ok: true; annotation: DashboardAnnotationDTO } | { ok: false; error: string }> {
  const title = input.title.trim();
  if (!title || title.length > 140) return { ok: false, error: "Informe um título entre 1 e 140 caracteres." };

  const session = await authorize("member");
  const db = await createServerSupabase();
  const { data, error } = await db
    .from("dashboard_annotations")
    .insert({
      workspace_id: session.workspace.id,
      dashboard_id: input.dashboardId,
      event_date: input.eventDate,
      title,
      note: (input.note ?? "").trim().slice(0, 2000),
      category: input.category,
      visible_to_client: input.visibleToClient,
      created_by: session.user.id,
    })
    .select("id, dashboard_id, event_date, title, note, category, visible_to_client, created_at")
    .single();

  if (error || !data) return { ok: false, error: error?.message ?? "Não foi possível salvar a anotação." };
  await logActivity({
    workspaceId: session.workspace.id,
    actorId: session.user.id,
    event: "dashboard_annotation.created",
    entityType: "dashboard",
    entityId: input.dashboardId,
    metadata: { annotationId: data.id, category: data.category, visibleToClient: data.visible_to_client },
  });
  revalidatePath(`/painel/dashboards/${input.dashboardId}`);
  return {
    ok: true,
    annotation: {
      id: data.id,
      dashboardId: data.dashboard_id,
      eventDate: data.event_date,
      title: data.title,
      note: data.note,
      category: data.category as AnnotationCategory,
      visibleToClient: data.visible_to_client,
      createdAt: data.created_at,
    },
  };
}

export async function toggleAnnotationVisibility(
  annotationId: string,
  visibleToClient: boolean,
  dashboardId: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const session = await authorize("member");
  const db = await createServerSupabase();
  const { error } = await db
    .from("dashboard_annotations")
    .update({ visible_to_client: visibleToClient })
    .eq("id", annotationId)
    .eq("workspace_id", session.workspace.id);
  if (error) return { ok: false, error: error.message };
  await logActivity({
    workspaceId: session.workspace.id,
    actorId: session.user.id,
    event: "dashboard_annotation.visibility_updated",
    entityType: "dashboard",
    entityId: dashboardId,
    metadata: { annotationId, visibleToClient },
  });
  revalidatePath(`/painel/dashboards/${dashboardId}`);
  return { ok: true };
}

export async function deleteDashboardAnnotation(
  annotationId: string,
  dashboardId: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const session = await authorize("member");
  const db = await createServerSupabase();
  const { error } = await db
    .from("dashboard_annotations")
    .delete()
    .eq("id", annotationId)
    .eq("workspace_id", session.workspace.id);
  if (error) return { ok: false, error: error.message };
  await logActivity({
    workspaceId: session.workspace.id,
    actorId: session.user.id,
    event: "dashboard_annotation.deleted",
    entityType: "dashboard",
    entityId: dashboardId,
    metadata: { annotationId },
  });
  revalidatePath(`/painel/dashboards/${dashboardId}`);
  return { ok: true };
}

export async function createDashboardGoal(input: {
  dashboardId: string;
  metric: GoalMetricId;
  label?: string;
  targetValue: number;
  period: GoalPeriod;
  visibleToClient: boolean;
}): Promise<{ ok: true; goal: DashboardGoalDTO } | { ok: false; error: string }> {
  if (!Number.isFinite(input.targetValue) || input.targetValue <= 0) {
    return { ok: false, error: "Informe um valor alvo maior que zero." };
  }

  const session = await authorize("member");
  const db = await createServerSupabase();
  const { data, error } = await db
    .from("dashboard_goals")
    .insert({
      workspace_id: session.workspace.id,
      dashboard_id: input.dashboardId,
      metric: input.metric,
      label: (input.label ?? "").trim().slice(0, 100),
      target_value: input.targetValue,
      period: input.period,
      visible_to_client: input.visibleToClient,
      created_by: session.user.id,
    })
    .select("id, dashboard_id, metric, label, target_value, period, visible_to_client, created_at")
    .single();

  if (error || !data) return { ok: false, error: error?.message ?? "Não foi possível salvar a meta." };
  await logActivity({
    workspaceId: session.workspace.id,
    actorId: session.user.id,
    event: "dashboard_goal.created",
    entityType: "dashboard",
    entityId: input.dashboardId,
    metadata: { goalId: data.id, metric: data.metric, targetValue: Number(data.target_value) },
  });
  revalidatePath(`/painel/dashboards/${input.dashboardId}`);
  return {
    ok: true,
    goal: {
      id: data.id,
      dashboardId: data.dashboard_id,
      metric: data.metric as GoalMetricId,
      label: data.label,
      targetValue: Number(data.target_value),
      period: data.period as GoalPeriod,
      visibleToClient: data.visible_to_client,
      createdAt: data.created_at,
    },
  };
}

export async function toggleGoalVisibility(
  goalId: string,
  visibleToClient: boolean,
  dashboardId: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const session = await authorize("member");
  const db = await createServerSupabase();
  const { error } = await db
    .from("dashboard_goals")
    .update({ visible_to_client: visibleToClient })
    .eq("id", goalId)
    .eq("workspace_id", session.workspace.id);
  if (error) return { ok: false, error: error.message };
  await logActivity({
    workspaceId: session.workspace.id,
    actorId: session.user.id,
    event: "dashboard_goal.visibility_updated",
    entityType: "dashboard",
    entityId: dashboardId,
    metadata: { goalId, visibleToClient },
  });
  revalidatePath(`/painel/dashboards/${dashboardId}`);
  return { ok: true };
}

export async function deleteDashboardGoal(
  goalId: string,
  dashboardId: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const session = await authorize("member");
  const db = await createServerSupabase();
  const { error } = await db
    .from("dashboard_goals")
    .delete()
    .eq("id", goalId)
    .eq("workspace_id", session.workspace.id);
  if (error) return { ok: false, error: error.message };
  await logActivity({
    workspaceId: session.workspace.id,
    actorId: session.user.id,
    event: "dashboard_goal.deleted",
    entityType: "dashboard",
    entityId: dashboardId,
    metadata: { goalId },
  });
  revalidatePath(`/painel/dashboards/${dashboardId}`);
  return { ok: true };
}

export async function createProjectGroup(input: {
  name: string;
  description?: string;
  projectIds: string[];
}): Promise<{ ok: true; groupId: string } | { ok: false; error: string }> {
  const name = input.name.trim();
  if (!name || name.length > 100) return { ok: false, error: "Informe um nome para o grupo." };

  const session = await authorize("member");
  const db = await createServerSupabase();
  const { data: group, error } = await db
    .from("project_groups")
    .insert({
      workspace_id: session.workspace.id,
      name,
      description: (input.description ?? "").trim().slice(0, 400),
      created_by: session.user.id,
    })
    .select("id")
    .single();

  if (error || !group) return { ok: false, error: error?.message ?? "Não foi possível criar o grupo." };

  if (input.projectIds.length > 0) {
    await db.from("project_group_items").insert(
      input.projectIds.map((pid) => ({
        group_id: group.id,
        project_id: pid,
        workspace_id: session.workspace.id,
      })),
    );
  }

  await logActivity({
    workspaceId: session.workspace.id,
    actorId: session.user.id,
    event: "project_group.created",
    entityType: "project_group",
    entityId: group.id,
    metadata: { name, count: input.projectIds.length },
  });

  revalidatePath("/painel/grupos");
  return { ok: true, groupId: group.id };
}

export async function deleteProjectGroup(groupId: string): Promise<{ ok: true } | { ok: false; error: string }> {
  const session = await authorize("member");
  const db = await createServerSupabase();
  const { error } = await db
    .from("project_groups")
    .delete()
    .eq("id", groupId)
    .eq("workspace_id", session.workspace.id);
  if (error) return { ok: false, error: error.message };

  await logActivity({
    workspaceId: session.workspace.id,
    actorId: session.user.id,
    event: "project_group.deleted",
    entityType: "project_group",
    entityId: groupId,
  });

  revalidatePath("/painel/grupos");
  return { ok: true };
}
