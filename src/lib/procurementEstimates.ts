import { supabase } from "@/integrations/supabase/client";
import type { Database, Json } from "@/integrations/supabase/types";

type EstimateRow = Database["public"]["Tables"]["project_procurement_estimates"]["Row"];
export type ProcurementEstimateSummary = Pick<EstimateRow, "id" | "name" | "updated_at">;
export type ProcurementEstimateVersion = Pick<EstimateRow, "id" | "revision">;
export type ProcurementEstimateRecord = Pick<EstimateRow, "id" | "name" | "revision" | "snapshot">;
export const procurementEstimatesKey = (projectId: string | null) => ["procurementEstimates", projectId] as const;

export async function listProcurementEstimates(projectId: string) {
  const { data, error } = await supabase.from("project_procurement_estimates")
    .select("id,name,updated_at").eq("project_id", projectId).order("updated_at", { ascending: false }).order("id");
  if (error) throw new Error(error.message);
  return data;
}

export async function getProcurementEstimate(projectId: string, estimateId: string): Promise<ProcurementEstimateRecord> {
  const { data, error } = await supabase.from("project_procurement_estimates")
    .select("id,name,revision,snapshot").eq("project_id", projectId).eq("id", estimateId).single();
  if (error) throw new Error("Could not open this estimate. Refresh and try again.");
  return data;
}

export async function saveProcurementEstimate(
  projectId: string, name: string, snapshot: Json, existing: ProcurementEstimateVersion | null,
): Promise<ProcurementEstimateVersion> {
  const { data, error } = existing
    ? await supabase.from("project_procurement_estimates")
      .update({ name, snapshot, revision: existing.revision + 1, updated_at: new Date().toISOString() })
      .eq("project_id", projectId).eq("id", existing.id).eq("revision", existing.revision)
      .select("id,revision").maybeSingle()
    : await supabase.from("project_procurement_estimates")
      .insert({ project_id: projectId, name, snapshot }).select("id,revision").single();
  if (error) throw new Error(error.message);
  if (!data) throw new Error("Someone changed this estimate. Reopen it to see the latest version before saving.");
  return data;
}
