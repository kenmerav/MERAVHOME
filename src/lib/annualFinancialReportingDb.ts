import { supabase } from "@/integrations/supabase/client";
import type { Json } from "@/integrations/supabase/types";
import { annualLaborKey, type ReportingEntry } from "./annualFinancialReporting";

export async function listAnnualFinancialReporting(year: number): Promise<ReportingEntry[]> {
  const results: ReportingEntry[] = [];
  for (let from = 0; ; from += 500) {
    const { data, error } = await supabase
      .from("financial_reporting_entries")
      .select("*")
      .eq("report_year", year)
      .order("entry_key")
      .range(from, from + 499);
    if (error) throw new Error("Annual reconciliation could not be loaded.");
    results.push(...((data ?? []) as unknown as ReportingEntry[]));
    if ((data ?? []).length < 500) return results;
  }
}

/** Editing labor changes only the separate annual reporting record. */
export async function saveAnnualLabor(
  year: number,
  value: number,
  source: string,
  complete: boolean,
  previous: ReportingEntry | null,
) {
  if (!Number.isFinite(value) || value < 0 || value >= 1e12 || !source.trim())
    throw new Error("Provide the actual amount and its source.");
  const key = annualLaborKey(year);
  const details = {
    ...(previous?.details ?? {}),
    category: "Internal labor / payroll",
    complete,
    coverage: complete ? "Verified annual total" : "Documented minimum / incomplete",
    // Changing one cost line cannot assert full company overhead coverage.
    total_overhead_complete: false,
  } as Json;
  const update = {
    amount: Math.round(value * 100) / 100,
    source: source.trim(),
    details,
    updated_at: new Date().toISOString(),
  };
  const query = previous
    ? supabase
        .from("financial_reporting_entries")
        .update(update)
        .eq("report_year", year)
        .eq("entry_key", key)
        .eq("updated_at", previous.updated_at)
    : supabase.from("financial_reporting_entries").insert({
        report_year: year,
        entry_key: key,
        entry_type: "overhead",
        ...update,
      });
  const { data, error } = await query.select("*").maybeSingle();
  if (error || !data)
    throw new Error("Labor may have changed elsewhere. Reload the report before retrying.");
  return data as unknown as ReportingEntry;
}

// Source-backed classification only; amount remains on the original cost.
export async function listAnnualCostClassifications(year: number) {
  const results: import("./financialCostClassification").CostClassification[] = [];
  for (let from = 0; ; from += 500) {
    const { data, error } = await supabase
      .from("financial_cost_classifications")
      .select("*")
      .eq("report_year", year)
      .order("cost_id")
      .range(from, from + 499);
    if (error) throw new Error("Annual cost classifications could not be loaded.");
    results.push(
      ...((data ?? []) as unknown as import("./financialCostClassification").CostClassification[]),
    );
    if ((data ?? []).length < 500) return results;
  }
}
