import type { Database } from "@/integrations/supabase/types";
import { parseInvoiceCost } from "@/lib/productInvoiceProfit";

export type ProjectInvoiceFee = Database["public"]["Tables"]["project_invoice_fees"]["Row"];
export type ProjectInvoiceFeeInput = Pick<ProjectInvoiceFee, "name" | "our_cost" | "client_price" | "taxable">;

export type ProductInvoiceServiceFee = {
  id: string;
  name: string;
  amount: string;
  taxable: boolean;
  projectFeeId?: string;
};

export function validateProjectInvoiceFee(nameInput: string, ourInput: string, clientInput: string, taxable: boolean): ProjectInvoiceFeeInput {
  const name = nameInput.trim();
  const our_cost = parseInvoiceCost(ourInput);
  const client_price = parseInvoiceCost(clientInput);
  if (!name || name.length > 120) throw new Error("Enter a fee name of 1–120 characters.");
  if (our_cost === null) throw new Error("Enter our cost, or 0 if there is none.");
  if (client_price === null || client_price <= 0) throw new Error("Enter a client price greater than 0.");
  return { name, our_cost, client_price, taxable };
}

export function invoiceFeesFromProject(rows: readonly ProjectInvoiceFee[]): ProductInvoiceServiceFee[] {
  return rows.filter((fee) => fee.active).map((fee) => ({
    id: `project-fee-${fee.id}`,
    projectFeeId: fee.id,
    name: fee.name,
    amount: Number(fee.client_price).toFixed(2),
    taxable: fee.taxable,
  }));
}

export function mergeProjectInvoiceFees(defaults: ProductInvoiceServiceFee[], saved: ProductInvoiceServiceFee[]) {
  const names = new Set(defaults.map((fee) => fee.name.trim().toLowerCase()));
  return [
    ...defaults,
    ...saved.filter((fee) => !fee.projectFeeId && !names.has(fee.name.trim().toLowerCase())),
  ];
}
