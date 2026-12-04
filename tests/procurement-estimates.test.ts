import { describe, expect, it } from "vitest";
import {
  buildProductInvoiceHtml, invoiceDraftFromEstimate, makeEstimateSnapshot, makeProductInvoiceDraft,
  productInvoiceTotals, readEstimateSnapshot,
} from "@/components/ProductInvoiceCreator";
import type { Json } from "@/integrations/supabase/types";

const draft = makeProductInvoiceDraft({
  projectName: "Project A", clientName: "Client A", defaultTaxRate: "8", onlyApproved: false,
  items: [{ id: "lamp", material: {
    client_product_name: "Floor lamp", category: "Lighting", quantity: 3, quantity_unit: "count", image_url: null,
    color: "Bronze", product_url: "https://vendor.example/lamp", cad_label: null, notes: null,
  }, room_product: { product: {
    id: "prod", name: "Lamp", category: "Lighting", price: "100", unit_cost: "65",
    shipping: "12", image_url: null, vendor: "Vendor", finish: "Bronze",
    dimensions: null, sku: null, product_url: null,
  }, room: { id: "room", name: "Living room" } } }],
});

describe("saved procurement estimates", () => {
  it("reopens exact quoted prices, quantities, fees, notes, and display options", () => {
    const edited = structuredClone(draft);
    edited.lines[0].quantity = "2";
    edited.lines[0].unitPrice = "140";
    edited.lines[0].subtitleOverride = "";
    edited.serviceFees = [{ id: "installation", name: "Installation", amount: "250", taxable: false }];
    const snapshot = makeEstimateSnapshot(edited, "Installation included", true);
    const reopened = readEstimateSnapshot(JSON.parse(JSON.stringify(snapshot)));
    expect(reopened).toEqual(snapshot);
    expect(productInvoiceTotals(reopened.draft)).toMatchObject({ subtotal: 280, shipping: 12, total: 564.4 });
    expect(productInvoiceTotals(reopened.draft).tax).toBeCloseTo(22.4);
    expect(reopened.draft.lines[0].subtitleOverride).toBe("");
  });

  it("carries quote edits to an invoice draft without carrying old payment details", () => {
    const edited = { ...draft, paid: "75", dueDate: "2025-01-01", stripeLink: "https://buy.stripe.com/stale", stripePaymentLinkId: "stale" };
    const estimate = makeEstimateSnapshot(edited, "Order subject to availability", true).draft;
    const invoice = invoiceDraftFromEstimate(estimate, "2026-12-04");
    const totals = productInvoiceTotals(invoice);
    expect(invoice).toMatchObject({ invoiceDate: "2026-12-04", notes: "Order subject to availability", showProductLinks: true, paid: "", dueDate: "", stripeLink: "", stripePaymentLinkId: "" });
    expect(invoice.lines).toEqual(edited.lines);
    expect(totals.balance).toBe(totals.total);
    const html = buildProductInvoiceHtml(invoice, totals);
    expect(html).toContain("https://vendor.example/lamp");
    expect(html).not.toContain("https://buy.stripe.com/stale");
    expect(edited.paid).toBe("75");
  });

  it.each([null, [], { version: 2 }, { version: 1, draft: {} }, { version: 1, draft: { ...draft, lines: [null] } }] as Json[])("rejects invalid snapshots", (snapshot) => {
    expect(() => readEstimateSnapshot(snapshot)).toThrow("could not be read");
  });
});
