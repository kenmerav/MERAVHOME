import { supabase } from "@/integrations/supabase/client";
import type { Json } from "@/integrations/supabase/types";
import type { FinancialInvoice } from "./db";
import type { ProfitabilityInput, ProjectProfitability } from "./projectProfitability";
export async function listProfitability(): Promise<ProjectProfitability[]> {
  const { data, error } = await supabase.from("project_profitability").select("*");
  if (error) throw new Error("Unable to read project profitability. Check migration and access.");
  return (data ?? []) as unknown as ProjectProfitability[];
}
export async function getProfitability(projectId: string): Promise<ProjectProfitability | null> {
  const { data, error } = await supabase
    .from("project_profitability")
    .select("*")
    .eq("project_id", projectId)
    .maybeSingle();
  if (error) throw new Error("Unable to read project profitability. Check migration and access.");
  return data as unknown as ProjectProfitability | null;
}
export async function listProfitabilityInvoices(projectId?: string): Promise<FinancialInvoice[]> {
  let query = supabase
    .from("financial_invoices")
    .select(
      "id,project_id,file_name,invoice_date,client_name,provider_name,total_amount,paid_amount,balance_due,raw_text,client_visible,created_at,updated_at,payments:financial_invoice_payments(*),adjustments:financial_invoice_adjustments(*)",
    );
  if (projectId) query = query.eq("project_id", projectId);
  const { data, error } = await query.order("invoice_date", {
    ascending: false,
    nullsFirst: false,
  });
  if (error) throw new Error("Unable to verify invoice records.");
  return (data ?? []) as unknown as FinancialInvoice[];
}
export async function saveProfitability(
  projectId: string,
  state: ProfitabilityInput,
  revision: number | null,
): Promise<ProjectProfitability> {
  const payload = {
    invoice_reviews: state.invoice_reviews as unknown as Json,
    direct_costs: state.direct_costs as unknown as Json,
    costs_reviewed_through: state.costs_reviewed_through,
    updated_at: new Date().toISOString(),
  };
  const query =
    revision === null
      ? supabase.from("project_profitability").insert({ project_id: projectId, ...payload })
      : supabase
          .from("project_profitability")
          .update({ ...payload, revision: revision + 1 })
          .eq("project_id", projectId)
          .eq("revision", revision);
  const { data, error } = await query.select("*").maybeSingle();
  if (error?.code === "23505" || (!error && !data))
    throw new Error("This project changed elsewhere. Reload the current review and try again.");
  if (error) throw new Error("Unable to save project reconciliation.");
  return data as unknown as ProjectProfitability;
}
