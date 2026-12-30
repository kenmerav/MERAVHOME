import { financialInvoiceLedger } from "./financialInvoiceLedger";
import type { FinancialInvoice } from "./db";
import { parseInvoiceCost } from "./productInvoiceProfit";

export const DIRECT_COST_CATEGORIES = [
  "Products & materials",
  "Outsourced design / Blue Sky",
  "Direct labor",
  "Freight",
  "Receiving & storage",
  "Installation",
  "Payment processing",
  "Other direct cost",
  "Vendor credit",
] as const;
export type DirectCostCategory = (typeof DIRECT_COST_CATEGORIES)[number];
export type InvoiceReview = {
  disposition: "include" | "exclude";
  // The verified pre-tax, net-of-client-credit revenue, not the amount paid.
  revenue: number | null;
  ledgerTotal: number;
  source: string;
};
export type DirectCost = {
  id: string;
  date: string;
  category: DirectCostCategory;
  vendor: string;
  amount: number;
  reference: string;
};
export type ProjectProfitability = {
  project_id: string;
  invoice_reviews: Record<string, InvoiceReview>;
  direct_costs: DirectCost[];
  costs_reviewed_through: string | null;
  revision: number;
  updated_at: string;
};
export type ProfitabilityInput = Pick<
  ProjectProfitability,
  "invoice_reviews" | "direct_costs" | "costs_reviewed_through"
>;
export const blankProfitability = (): ProfitabilityInput => ({
  invoice_reviews: {},
  direct_costs: [],
  costs_reviewed_through: null,
});

const round = (value: number) => Math.round((value + Number.EPSILON) * 100) / 100;
const isAmount = (value: unknown): value is number =>
  typeof value === "number" && Number.isFinite(value) && value >= 0;
export const invoiceDate = (invoice: FinancialInvoice) =>
  (invoice.invoice_date ?? invoice.created_at).slice(0, 10);
export function suggestedInvoiceRevenue(invoice: FinancialInvoice): number | null {
  const ledger = financialInvoiceLedger(invoice);
  // Product invoices save their sales tax; never assume a historical PDF is tax exempt.
  try {
    const parsed = JSON.parse(invoice.raw_text ?? "");
    if (
      parsed?.type === "product_invoice" &&
      isAmount(parsed.totals?.tax) &&
      ledger.creditTotal === 0 &&
      ledger.chargeTotal === 0 &&
      parsed.totals.tax <= ledger.adjustedTotal
    ) {
      return round(ledger.adjustedTotal - parsed.totals.tax);
    }
  } catch {
    /* Manual review needed */
  }
  return null;
}
export function currentInvoiceReview(
  invoice: FinancialInvoice,
  review?: InvoiceReview,
): InvoiceReview | null {
  if (!review || !review.source?.trim() || !["include", "exclude"].includes(review.disposition))
    return null;
  const ledger = financialInvoiceLedger(invoice);
  if (Math.abs(ledger.adjustedTotal - review.ledgerTotal) > 0.005) return null;
  if (
    review.disposition === "include" &&
    (!isAmount(review.revenue) || review.revenue > ledger.adjustedTotal + 0.005)
  )
    return null;
  return review;
}
export function directCostNet(cost: DirectCost) {
  if (!isAmount(cost.amount)) return 0;
  return cost.category === "Vendor credit" ? -cost.amount : cost.amount;
}
export type InvoiceEvidenceStatus = "included" | "excluded" | "needs-review" | "duplicate-payment";

export function profitabilityInvoiceEvidence(
  invoices: FinancialInvoice[],
  state: ProfitabilityInput | null,
  inRange: (date: string) => boolean = () => true,
) {
  const seenPaymentIntents = new Set<string>();
  return invoices
    .filter((invoice) => inRange(invoiceDate(invoice)))
    .map((invoice) => {
      const savedReview = state?.invoice_reviews[invoice.id];
      const review = currentInvoiceReview(invoice, savedReview);
      const ledger = financialInvoiceLedger(invoice);
      let status: InvoiceEvidenceStatus = "needs-review";
      if (review?.disposition === "exclude") status = "excluded";
      if (review?.disposition === "include") {
        const ids = new Set(
          (invoice.payments ?? [])
            .filter((p) => p.status === "paid")
            .map((p) => p.stripe_payment_intent_id)
            .filter((id): id is string => !!id),
        );
        try {
          const raw = JSON.parse(invoice.raw_text ?? "");
          if (
            raw?.type === "stripe_paid_receipt" &&
            typeof raw.stripe_payment_intent_id === "string"
          )
            ids.add(raw.stripe_payment_intent_id);
        } catch {}
        if ([...ids].some((id) => seenPaymentIntents.has(id))) status = "duplicate-payment";
        else {
          status = "included";
          ids.forEach((id) => seenPaymentIntents.add(id));
        }
      }
      return { invoice, ledger, review, savedReview, status };
    });
}
export function calculateProjectProfitability(
  invoices: FinancialInvoice[],
  state: ProfitabilityInput | null,
  inRange: (date: string) => boolean = () => true,
) {
  let revenue = 0,
    paid = 0,
    due = 0,
    unreviewed = 0,
    included = 0,
    excluded = 0;
  const relevantInvoices = invoices.filter((i) => inRange(invoiceDate(i)));
  const costs = (state?.direct_costs ?? []).filter((c) => inRange(c.date));
  const invalidCosts = costs.filter(
    (c) =>
      !isAmount(c.amount) ||
      !c.reference?.trim() ||
      !c.vendor?.trim() ||
      !DIRECT_COST_CATEGORIES.includes(c.category),
  ).length;
  const costBreakdown = Object.fromEntries(
    DIRECT_COST_CATEGORIES.map((category) => [
      category,
      round(
        costs.filter((c) => c.category === category).reduce((sum, c) => sum + directCostNet(c), 0),
      ),
    ]),
  );
  const directCosts = round(costs.reduce((sum, c) => sum + directCostNet(c), 0));
  let overlap = 0;
  for (const row of profitabilityInvoiceEvidence(invoices, state, inRange)) {
    if (row.status === "needs-review") {
      unreviewed++;
      continue;
    }
    if (row.status === "excluded") {
      excluded++;
      continue;
    }
    if (row.status === "duplicate-payment") {
      overlap++;
      continue;
    }
    included++;
    revenue += row.review!.revenue!;
    paid += row.ledger.netPaid;
    due += row.ledger.balanceDue;
  }
  const latestDate = [
    ...relevantInvoices
      .filter(
        (i) => currentInvoiceReview(i, state?.invoice_reviews[i.id])?.disposition !== "exclude",
      )
      .map(invoiceDate),
    ...costs.map((c) => c.date),
  ]
    .sort()
    .at(-1);
  const costsReviewed =
    !!state?.costs_reviewed_through && (!latestDate || state.costs_reviewed_through >= latestDate);
  const complete =
    included > 0 && unreviewed === 0 && overlap === 0 && invalidCosts === 0 && costsReviewed;
  const grossProfit = complete ? round(revenue - directCosts) : null;
  return {
    revenue: round(revenue),
    paid: round(paid),
    due: round(due),
    directCosts,
    grossProfit,
    margin: grossProfit !== null && revenue > 0 ? (grossProfit / revenue) * 100 : null,
    included,
    excluded,
    unreviewed,
    overlap,
    invalidCosts,
    costBreakdown,
    costsReviewed,
    checkedThrough: state?.costs_reviewed_through ?? null,
    complete,
    invoiceCount: relevantInvoices.length,
  };
}
export function validateDirectCost(input: Omit<DirectCost, "id">, previous: DirectCost[]) {
  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(input.date) ||
    !input.vendor.trim() ||
    !input.reference.trim() ||
    !DIRECT_COST_CATEGORIES.includes(input.category) ||
    !isAmount(input.amount)
  )
    throw new Error("Date, vendor, cost category, amount and receipt reference are required.");
  if (
    previous.some((c) => c.reference.trim().toLowerCase() === input.reference.trim().toLowerCase())
  )
    throw new Error(
      "That cost reference has already been recorded. Use a unique source line reference for split receipts.",
    );
  return {
    ...input,
    vendor: input.vendor.trim(),
    reference: input.reference.trim(),
    amount: round(input.amount),
  };
}
export { parseInvoiceCost };
