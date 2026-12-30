import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import {
  EvidenceSource,
  evidenceSourceParts,
  ProfitabilityEvidence,
} from "../src/components/ProfitabilityEvidence";
import type { FinancialInvoice } from "../src/lib/db";
import {
  blankProfitability,
  calculateProjectProfitability,
  profitabilityInvoiceEvidence,
  type ProfitabilityInput,
} from "../src/lib/projectProfitability";

const invoice = (id: string, changes: Partial<FinancialInvoice> = {}): FinancialInvoice => ({
  id,
  project_id: "p1",
  file_name: "Final invoice",
  client_name: "Test client",
  provider_name: "MERAV",
  pdf_data_url: null,
  invoice_date: "2026-12-12",
  total_amount: 1100,
  paid_amount: 1100,
  balance_due: 0,
  client_visible: false,
  raw_text: JSON.stringify({ type: "stripe_paid_receipt", stripe_payment_intent_id: "pi_same" }),
  created_at: "2026-12-12",
  updated_at: "2026-12-12",
  ...changes,
});
const state: ProfitabilityInput = {
  ...blankProfitability(),
  invoice_reviews: {
    i1: {
      disposition: "include",
      revenue: 1000,
      ledgerTotal: 1100,
      source: "Sent invoice https://mail.google.com/mail/u/0/#all/abc",
    },
    i2: { disposition: "include", revenue: 1000, ledgerTotal: 1100, source: "Duplicate receipt" },
    i3: { disposition: "exclude", revenue: null, ledgerTotal: 1100, source: "Superseded" },
    i4: { disposition: "include", revenue: 1000, ledgerTotal: 1100, source: "Stale invoice" },
  },
  direct_costs: [
    {
      id: "c1",
      date: "2026-12-15",
      category: "Products & materials",
      vendor: "Vendor A",
      amount: 600,
      reference: "Invoice 123, paid https://mail.google.com/mail/u/0/#all/xyz",
    },
    {
      id: "c2",
      date: "2026-12-16",
      category: "Vendor credit",
      vendor: "Vendor A",
      amount: 50,
      reference: "Return 321",
    },
    {
      id: "c3",
      date: "2025-01-01",
      category: "Other direct cost",
      vendor: "Old vendor",
      amount: 900,
      reference: "Old receipt",
    },
  ],
};
describe("source-backed profitability evidence", () => {
  it("shares exactly the invoice review classification and duplicate logic with profitability totals", () => {
    const invoices = [
      invoice("i1"),
      invoice("i2"),
      invoice("i3"),
      invoice("i4", { total_amount: 1200 }),
      invoice("i5", { invoice_date: "2025-01-01" }),
    ];
    const inRange = (date: string) => date.startsWith("2026");
    const evidence = profitabilityInvoiceEvidence(invoices, state, inRange);
    expect(evidence.map((r) => r.status)).toEqual([
      "included",
      "duplicate-payment",
      "excluded",
      "needs-review",
    ]);
    const total = calculateProjectProfitability(invoices, state, inRange);
    expect(total).toMatchObject({
      revenue: 1000,
      directCosts: 550,
      included: 1,
      excluded: 1,
      overlap: 1,
      unreviewed: 1,
      grossProfit: null,
    });
    expect(
      evidence.filter((r) => r.status === "included").reduce((s, r) => s + r.review!.revenue!, 0),
    ).toBe(total.revenue);
  });
  it("renders source notes and clickable evidence links without claiming incomplete profit", () => {
    const html = renderToStaticMarkup(
      createElement(ProfitabilityEvidence, {
        invoices: [invoice("i1"), invoice("i2"), invoice("i3")],
        state,
        inRange: (date: string) => date.startsWith("2026"),
      }),
    );
    expect(html).toContain("Revenue less recorded costs");
    expect(html).toContain("Not final profit".toLowerCase());
    expect(html).toContain("Vendor A");
    expect(html).toContain("Invoice 123");
    expect(html).toContain('href="https://mail.google.com/mail/u/0/#all/xyz"');
    expect(html).toContain('href="https://mail.google.com/mail/u/0/#all/abc"');
    expect(html).toContain("Duplicate payment");
    expect(html).toContain("Excluded");
    expect(html).not.toContain("Old vendor");
    expect(html).toContain("$550.00");
  });
  it("keeps unassigned invoice records read-only and out of revenue", () => {
    const html = renderToStaticMarkup(
      createElement(ProfitabilityEvidence, {
        invoices: [invoice("i1", { project_id: null })],
        state: null,
        unassigned: true,
      }),
    );
    expect(html).toContain("Unassigned");
    expect(html).toContain("not included in project totals");
    expect(html).not.toContain("Revenue less recorded costs");
    expect(html).not.toContain("Direct expense sources");
  });
  it("opens source references, deduplicates actual payment IDs, and rejects credentialed or payment checkout links", () => {
    const p = evidenceSourceParts(
      "Receipt 123 / pi_ABC123 https://dashboard.stripe.com/payments/pi_ABC123 ; https://mail.google.com/mail/u/0/#all/abc ;; https://user:pass@example.com/x https://buy.stripe.com/link",
    );
    expect(p.links.map((l) => l.url)).toEqual([
      "https://dashboard.stripe.com/payments/pi_ABC123",
      "https://mail.google.com/mail/u/0/#all/abc",
    ]);
    const markup = renderToStaticMarkup(
      createElement(EvidenceSource, {
        reference:
          "javascript:alert(1) https://user:pass@example.com/x https://checkout.stripe.com/pay/test",
      }),
    );
    expect(markup).not.toContain("href=");
  });
});
