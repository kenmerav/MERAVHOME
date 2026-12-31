import { describe, expect, it } from "vitest";
import type { FinancialInvoice } from "../src/lib/db";
import { buildAnnualReporting, type ReportingEntry } from "../src/lib/annualFinancialReporting";
import { type ProjectProfitability } from "../src/lib/projectProfitability";
const project = (id: string, name = id) => ({ id, name, client_name: "Client" });
const invoice = (
  id: string,
  project_id: string | null,
  changes: Partial<FinancialInvoice> = {},
): FinancialInvoice => ({
  id,
  project_id,
  file_name: "Invoice",
  client_name: "Client",
  provider_name: "MERAV",
  pdf_data_url: null,
  invoice_date: "2026-03-04",
  total_amount: 1100,
  paid_amount: 1100,
  balance_due: 0,
  client_visible: false,
  raw_text: null,
  created_at: "2026-03-04",
  updated_at: "2026-03-04",
  ...changes,
});
const review = (
  project_id: string,
  invoiceId: string,
  costs: ProjectProfitability["direct_costs"] = [],
): ProjectProfitability => ({
  project_id,
  invoice_reviews: {
    [invoiceId]: {
      disposition: "include",
      revenue: 1000,
      ledgerTotal: 1100,
      source: "Verified sent invoice",
    },
  },
  direct_costs: costs,
  costs_reviewed_through: "2026-12-31",
  revision: 1,
  updated_at: "2026-12-31",
});
const entry = (
  entry_key: string,
  entry_type: ReportingEntry["entry_type"],
  values: Partial<ReportingEntry> = {},
): ReportingEntry => ({
  entry_key,
  entry_type,
  report_year: 2026,
  project_id: null,
  report_group: null,
  amount: null,
  source: "Verified source",
  details: {},
  created_at: "2026-12-31",
  updated_at: "2026-12-31",
  ...values,
});
const receiptRaw = (id: string) =>
  JSON.stringify({
    type: "stripe_paid_receipt",
    version: 1,
    stripe_payment_intent_id: id,
    description: "Receipt",
    currency: "usd",
    amount_cents: 110000,
  });
describe("annual management reporting", () => {
  it("groups confirmed project records without editing originals", () => {
    const projects = [project("p1", "Sample design"), project("p2", "Sample orders")];
    const invoices = [invoice("i1", "p1"), invoice("i2", "p2")];
    const reviews = [review("p1", "i1"), review("p2", "i2")];
    const original = JSON.stringify({ projects, invoices, reviews });
    const result = buildAnnualReporting(2026, projects, invoices, reviews, [
      entry("g1", "project_group", { project_id: "p1", report_group: "Sample project" }),
      entry("g2", "project_group", { project_id: "p2", report_group: "Sample project" }),
    ]);
    expect(result.rows).toHaveLength(1);
    expect(result.rows[0]).toMatchObject({
      name: "Sample project",
      revenue: 2000,
      included: 2,
      grossProfit: 2000,
    });
    expect(JSON.stringify({ projects, invoices, reviews })).toBe(original);
  });
  it("does not infer assignments from same name and leaves report-only groups separate", () => {
    const result = buildAnnualReporting(
      2026,
      [project("p1", "Historical test group")],
      [invoice("i1", "p1")],
      [review("p1", "i1")],
      [
        entry("pi_new", "receipt_mapping", {
          report_group: "Historical test group",
          amount: 900,
          details: { payment_intent_id: "pi_new", date: "2026-04-01" },
        }),
      ],
    );
    expect(result.rows).toHaveLength(2);
    expect(result.rows.find((row) => !row.projects.length)?.mappedReceipts).toBe(900);
    expect(result.totals.revenue).toBe(1000);
  });
  it("does not double count mapped gross cash or verified pre-tax revenue already represented by a reviewed receipt", () => {
    const result = buildAnnualReporting(
      2026,
      [project("p1")],
      [invoice("i1", "p1", { raw_text: receiptRaw("pi_existing") })],
      [review("p1", "i1")],
      [
        entry("pi_existing", "receipt_mapping", {
          project_id: "p1",
          amount: 1100,
          details: {
            invoice_id: "i1",
            payment_intent_id: "pi_existing",
            recognized_revenue: 1000,
            revenue_treatment: "incremental",
            date: "2026-03-04",
          },
        }),
        entry("pi_unmatched", "receipt_mapping", {
          report_group: "Historical",
          amount: 1600,
          details: { payment_intent_id: "pi_unmatched", date: "2026-04-01" },
        }),
        entry("pi_verified", "receipt_mapping", {
          report_group: "Historical",
          amount: 2100,
          details: {
            payment_intent_id: "pi_verified",
            recognized_revenue: 2000,
            revenue_treatment: "incremental",
            date: "2026-05-01",
          },
        }),
      ],
    );
    expect(result.mappedCount).toBe(3);
    expect(result.totals).toMatchObject({
      revenue: 3000,
      incrementalRevenue: 2000,
      mappedReceipts: 3700,
      mappedStripeReceipts: 3700,
    });
    expect(result.netProfit).toBeNull();
  });
  it("allows verified pre-tax fees settled partly by explicit client credit, not new cash", () => {
    const r = buildAnnualReporting(
      2026,
      [],
      [],
      [],
      [
        entry("pi_credit", "receipt_mapping", {
          report_group: "Credit settlement",
          amount: 259.1,
          details: {
            date: "2026-03-01",
            payment_intent_id: "pi_credit",
            recognized_revenue: 803.5,
            revenue_treatment: "incremental",
            credit_applied: 544.4,
            credit_applied_verified: true,
          },
        }),
        entry("pi_unproven", "receipt_mapping", {
          report_group: "Credit settlement",
          amount: 259.1,
          details: {
            date: "2026-04-01",
            payment_intent_id: "pi_unproven",
            recognized_revenue: 803.5,
            revenue_treatment: "incremental",
          },
        }),
      ],
    );
    expect(r.totals).toMatchObject({
      revenue: 803.5,
      mappedReceipts: 518.2,
      incrementalRevenue: 803.5,
    });
  });
  it("separates confirmed non-Stripe receipts and accepts only explicitly verified incremental amounts", () => {
    const result = buildAnnualReporting(
      2026,
      [],
      [],
      [],
      [
        entry("zelle-one", "receipt_mapping", {
          report_group: "History",
          amount: 500,
          details: {
            payment_method: "Zelle",
            date: "2026-02-02",
            recognized_revenue: 450,
            revenue_treatment: "incremental",
          },
        }),
        entry("zelle-two", "receipt_mapping", {
          report_group: "History",
          amount: 600,
          details: {
            payment_method: "Zelle",
            date: "2026-04-02",
            recognized_revenue: 550,
            revenue_treatment: "hold",
          },
        }),
      ],
    );
    expect(result.totals).toMatchObject({
      revenue: 450,
      mappedReceipts: 1100,
      mappedOtherReceipts: 1100,
      mappedStripeReceipts: 0,
    });
  });
  it("records fees only once against exact transaction/intent sources, and company labor outside project costs", () => {
    const existingFee = {
      id: "txn_one",
      vendor: "Stripe",
      date: "2026-03-04",
      amount: 5,
      category: "Payment processing" as const,
      reference: "txn_one / pi_one",
    };
    const result = buildAnnualReporting(
      2026,
      [project("p1")],
      [invoice("i1", "p1")],
      [review("p1", "i1", [existingFee])],
      [
        entry("pi_one", "receipt_mapping", {
          project_id: "p1",
          amount: 1100,
          details: {
            payment_intent_id: "pi_one",
            balance_transaction_id: "txn_one",
            fee: 5,
            date: "2026-03-04",
          },
        }),
        entry("pi_two", "receipt_mapping", {
          project_id: "p1",
          amount: 2100,
          details: {
            payment_intent_id: "pi_two",
            balance_transaction_id: "txn_two",
            fee: 6,
            date: "2026-05-01",
          },
        }),
        entry("cost3", "direct_cost", {
          project_id: "p1",
          amount: 100,
          details: {
            id: "cost3",
            vendor: "Supplier",
            category: "Products & materials",
            date: "2026-06-01",
          },
        }),
        entry("company-labor-2026", "overhead", {
          amount: 500,
          details: { coverage: "incomplete" },
        }),
      ],
    );
    expect(result.totals).toMatchObject({ costs: 111, knownOverhead: 500 });
    expect(result.labor?.amount).toBe(500);
    expect(result.netProfit).toBeNull();
    expect(result.rows[0].state.direct_costs.map((cost) => cost.id)).toEqual([
      "txn_one",
      "cost3",
      "txn_two",
    ]);
  });
  it("overlays reviewed unassigned invoice evidence without changing ledger assignment, with gross receipt held from incremental revenue", () => {
    const invoices = [invoice("i0", null)];
    const result = buildAnnualReporting(
      2026,
      [project("p1")],
      invoices,
      [],
      [
        entry("review", "invoice_review", {
          project_id: "p1",
          details: {
            invoice_id: "i0",
            disposition: "include",
            recognized_revenue: 1000,
            ledger_total: 1100,
          },
        }),
        entry("mapped", "receipt_mapping", {
          project_id: "p1",
          amount: 1100,
          details: { invoice_id: "i0", recognized_revenue: 1000, revenue_treatment: "incremental" },
        }),
      ],
    );
    expect(result.totals).toMatchObject({
      revenue: 1000,
      mappedReceipts: 0,
      incrementalRevenue: 0,
    });
    expect(invoices[0].project_id).toBeNull();
    expect(result.unresolvedUnassigned).toHaveLength(0);
  });
  it("preserves prior review from base and excludes a changed or draft invoice only in the annual view", () => {
    const invoices = [invoice("i1", "p1"), invoice("draft", "p1")];
    const reviewed = review("p1", "i1");
    const result = buildAnnualReporting(
      2026,
      [project("p1")],
      invoices,
      [reviewed],
      [
        entry("draft", "invoice_review", {
          project_id: "p1",
          details: { invoice_id: "draft", disposition: "exclude", ledger_total: 1100 },
        }),
        entry("company-labor-2026", "overhead", { amount: 500, details: { complete: true } }),
      ],
    );
    expect(result.rows[0]).toMatchObject({ revenue: 1000, excluded: 1 });
    expect(reviewed.invoice_reviews).not.toHaveProperty("draft");
    expect(result.netProfit).toBeNull();
  });
});
