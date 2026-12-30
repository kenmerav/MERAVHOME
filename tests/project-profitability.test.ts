import { describe, expect, it } from "vitest";
import type { FinancialInvoice } from "../src/lib/db";
import {
  blankProfitability,
  calculateProjectProfitability,
  currentInvoiceReview,
  suggestedInvoiceRevenue,
  validateDirectCost,
  type DirectCost,
  type ProfitabilityInput,
} from "../src/lib/projectProfitability";
const invoice = (data: Partial<FinancialInvoice> = {}): FinancialInvoice => ({
  id: "i1",
  project_id: "p1",
  file_name: "Invoice",
  client_name: "Test",
  provider_name: "MERAV",
  pdf_data_url: null,
  invoice_date: "2026-12-12",
  total_amount: 1100,
  paid_amount: 1100,
  balance_due: 0,
  client_visible: false,
  raw_text: JSON.stringify({ type: "product_invoice", totals: { tax: 100 } }),
  created_at: "2026-12-12",
  updated_at: "2026-12-12",
  ...data,
});
const cost: DirectCost = {
  id: "c1",
  date: "2026-12-14",
  category: "Products & materials",
  vendor: "Vendor",
  amount: 600,
  reference: "Receipt#123",
};
const reviewed: ProfitabilityInput = {
  ...blankProfitability(),
  invoice_reviews: {
    i1: { disposition: "include", revenue: 1000, ledgerTotal: 1100, source: "Sent final invoice" },
  },
  direct_costs: [cost],
  costs_reviewed_through: "2026-12-29",
};
describe("project profitability", () => {
  it("does not assume unknown expenses or unreviewed invoices are zero profit", () => {
    expect(calculateProjectProfitability([invoice()], blankProfitability()).grossProfit).toBeNull();
    expect(
      calculateProjectProfitability([invoice()], { ...reviewed, costs_reviewed_through: null })
        .grossProfit,
    ).toBeNull();
  });
  it("subtracts actual costs exactly once, not selection profit, and excludes sales tax", () => {
    expect(suggestedInvoiceRevenue(invoice())).toBe(1000);
    expect(calculateProjectProfitability([invoice()], reviewed)).toMatchObject({
      revenue: 1000,
      paid: 1100,
      directCosts: 600,
      grossProfit: 400,
      margin: 40,
    });
  });
  it("keeps historical estimates and duplicate receipts excluded", () => {
    const duplicate = invoice({ id: "i2", total_amount: 1100, paid_amount: 0 });
    const state = {
      ...reviewed,
      invoice_reviews: {
        ...reviewed.invoice_reviews,
        i2: {
          disposition: "exclude" as const,
          revenue: null,
          ledgerTotal: 1100,
          source: "Superseded estimate",
        },
      },
    };
    expect(calculateProjectProfitability([invoice(), duplicate], state)).toMatchObject({
      included: 1,
      excluded: 1,
      grossProfit: 400,
      revenue: 1000,
    });
    expect(calculateProjectProfitability([invoice(), duplicate], reviewed).grossProfit).toBeNull();
  });
  it("invalidates a changed invoice total or missing source", () => {
    expect(
      currentInvoiceReview(invoice({ total_amount: 1200 }), reviewed.invoice_reviews.i1),
    ).toBeNull();
    expect(
      currentInvoiceReview(invoice(), { ...reviewed.invoice_reviews.i1, source: "" }),
    ).toBeNull();
  });
  it("uses vendor credits to offset costs and rejects duplicate cost reference", () => {
    const credit: DirectCost = {
      ...cost,
      id: "c2",
      reference: "Credit 222",
      category: "Vendor credit",
      amount: 100,
    };
    expect(
      calculateProjectProfitability([invoice()], { ...reviewed, direct_costs: [cost, credit] }),
    ).toMatchObject({ directCosts: 500, grossProfit: 500 });
    expect(() => validateDirectCost(cost, [cost])).toThrow(/already/);
  });
  it("requires review when actual costs are newer than last verified period", () => {
    expect(
      calculateProjectProfitability([invoice()], {
        ...reviewed,
        costs_reviewed_through: "2026-12-13",
      }).grossProfit,
    ).toBeNull();
  });
  it("blocks duplicate Stripe receipt identifiers even if both were marked included", () => {
    const raw_text = JSON.stringify({
      type: "stripe_paid_receipt",
      stripe_payment_intent_id: "pi_same",
    });
    const second = invoice({ id: "i2", raw_text });
    const state = {
      ...reviewed,
      invoice_reviews: { ...reviewed.invoice_reviews, i2: reviewed.invoice_reviews.i1 },
    };
    expect(calculateProjectProfitability([invoice({ raw_text }), second], state)).toMatchObject({
      overlap: 1,
      grossProfit: null,
      revenue: 1000,
    });
  });
  it("keeps adjustments in review instead of assuming a tax split", () => {
    expect(suggestedInvoiceRevenue(invoice({ raw_text: "Imported PDF" }))).toBeNull();
  });
});
