import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ProjectProfitabilityPanel } from "../src/components/ProjectProfitabilityPanel";
import type { FinancialInvoice } from "../src/lib/db";
const source: FinancialInvoice = {
  id: "invoice1",
  project_id: "project1",
  file_name: "Final products",
  pdf_data_url: null,
  invoice_date: "2026-12-01",
  client_name: "Client",
  provider_name: "MERAV",
  total_amount: 1100,
  paid_amount: 1100,
  balance_due: 0,
  raw_text: '{"type":"product_invoice","totals":{"tax":100}}',
  client_visible: false,
  created_at: "2026-12-01",
  updated_at: "2026-12-01",
};
function render(verified: boolean) {
  const client = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity } } });
  client.setQueryData(["financialInvoices", "project1", "profitability"], [source]);
  client.setQueryData(
    ["projectProfitability", "project1"],
    verified
      ? {
          project_id: "project1",
          invoice_reviews: {
            invoice1: {
              disposition: "include",
              revenue: 1000,
              ledgerTotal: 1100,
              source: "Sent approved invoice https://mail.google.com/mail/u/0/#all/source",
            },
          },
          direct_costs: [
            {
              id: "cost",
              date: "2026-12-02",
              category: "Products & materials",
              vendor: "Example",
              amount: 600,
              reference: "PO1 https://mail.google.com/mail/u/0/#all/vendor",
            },
          ],
          costs_reviewed_through: "2026-12-29",
          revision: 1,
          updated_at: "2026-12-29",
        }
      : null,
  );
  return renderToStaticMarkup(
    createElement(QueryClientProvider, {
      client,
      children: createElement(ProjectProfitabilityPanel, { projectId: "project1" }),
    }),
  );
}
describe("project financials profitability panel", () => {
  it("shows missing reviews instead of fake profit", () => {
    const html = render(false);
    expect(html).toContain("Profit stays incomplete");
    expect(html).toContain("Review needed");
    expect(html).not.toContain("$1,100.00</dd>");
  });
  it("renders verified net revenue, actual costs and gross profit", () => {
    const html = render(true);
    expect(html).toContain("$400.00");
    expect(html).toContain("40.0%");
    expect(html).toContain("Costs reconciled through 2026-12-29");
    expect(html).toContain("Sent approved invoice");
    expect(html).toContain('href="https://mail.google.com/mail/u/0/#all/source"');
    expect(html).toContain('href="https://mail.google.com/mail/u/0/#all/vendor"');
    expect(html).toContain('href="#financial-invoice-invoice1"');
  });
});
