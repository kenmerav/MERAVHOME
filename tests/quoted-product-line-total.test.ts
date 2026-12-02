import { describe, expect, it } from "vitest";
import { buildProductInvoiceHtml, makeProductInvoiceDraft, copyProductInvoiceDraft, productInvoiceTotals } from "@/components/ProductInvoiceCreator";
import { parseQuotedLineTotal, procurementTotals } from "@/lib/money";
import { productInvoiceDiscount } from "@/lib/productInvoiceDiscount";

function estimate(quote: number | null) {
  const item = {
    id: "primary-floor",
    material: { client_product_name: "Primary floor", category: "Tile & Stone", image_url: null,
      color: null, product_url: null, cad_label: null, notes: null, quantity: 223,
      quantity_unit: "square_feet" as const, quoted_line_total: quote },
    room_product: { product: { id: "tile", name: "Tile", category: "Tile", vendor: null,
      image_url: null, price: "2346.50", price_unit: "sq_ft" as const, unit_cost: null,
      shipping: null, finish: null, dimensions: null, sku: null, product_url: null } },
  };
  const input = { projectName: "Kaufman", clientName: "Client", items: [item], defaultTaxRate: "8", onlyApproved: false };
  return { item, input, draft: makeProductInvoiceDraft(input) };
}

describe("a retailer's rounded box subtotal", () => {
  it("uses the exact quote once in Procurement and the invoice, without changing the square footage", () => {
    const { item, draft } = estimate(2346.50);
    expect(procurementTotals([item], 8, {unknownAsZero: true}).subtotal).toBe(2346.50);
    expect(draft.lines[0]).toMatchObject({ quantity: "223", quantityUnit: "square_feet", quotedLineTotal: "2346.50" });
    const totals = productInvoiceTotals(draft);
    expect(totals).toMatchObject({subtotal: 2346.50, shipping: 0, tax: 187.72, total: 2534.22});
    expect(buildProductInvoiceHtml(draft, totals)).toContain("223 Sq Ft");
    expect(buildProductInvoiceHtml(draft, totals)).toContain("Quoted total");
    expect(productInvoiceDiscount(draft.lines)).toEqual({retail: 2346.50, discount: 0, incomplete: 0});
  });
  it("keeps ordinary rates when no fixed subtotal was entered", () => {
    const { item, draft } = estimate(null);
    expect(procurementTotals([item], 0, {unknownAsZero: true}).subtotal).toBe(523269.50);
    expect(productInvoiceTotals(draft).subtotal).toBe(523269.50);
  });
  it("preserves an invoice-specific override on copy when Procurement has not changed", () => {
    const { draft, input } = estimate(2346.50);
    draft.lines[0].quotedLineTotal = "2400.00";
    const copied = copyProductInvoiceDraft(makeProductInvoiceDraft(input), draft);
    expect(productInvoiceTotals(copied).subtotal).toBe(2400);
  });
  it("does not fall back to the square-foot rate when Total is chosen without a valid amount", () => {
    const { draft } = estimate(null);
    for (const invalid of ["", "2346.50 / sq ft", "2346.505"]) {
      draft.lines[0].quotedLineTotal = invalid;
      expect(productInvoiceTotals(draft).subtotal).toBeNaN();
    }
    draft.lines[0].quotedLineTotal = undefined;
    expect(productInvoiceTotals(draft).subtotal).toBe(523269.50);
  });
  it("only accepts a valid nonnegative amount and treats blank as clearance", () => {
    expect(parseQuotedLineTotal("$2,346.50")).toBe(2346.50);
    expect(parseQuotedLineTotal("")).toBeNull();
    expect(parseQuotedLineTotal("0")).toBe(0);
    expect(() => parseQuotedLineTotal("23.456")).toThrow();
    expect(() => parseQuotedLineTotal("-7")).toThrow();
  });
});
