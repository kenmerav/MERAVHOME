import { describe, expect, it } from "vitest";
import { buildProductInvoiceHtml, copyProductInvoiceDraft, makeProductInvoiceDraft, productInvoiceTotals } from "@/components/ProductInvoiceCreator";

function baseDraft(shipping: string | null = null, price = "$150", quantity = 1) {
  return makeProductInvoiceDraft({ projectName: "Lovesy", clientName: "Client", defaultTaxRate: "8", onlyApproved: false,
    items: [{ id: "lamp", material: { client_product_name: "Current lamp", category: "Lighting", quantity, quantity_unit: "count", image_url: null, color: null, product_url: null, cad_label: null, notes: null }, room_product: { product: { id: "p", name: "Lamp", category: "Lighting", vendor: null, image_url: null, price, retail_price: "$180", unit_cost: "$120", shipping, finish: null, dimensions: null, sku: null, product_url: null } } }],
  });
}

describe("starting a new invoice from a saved invoice", () => {
  it("refreshes prices and shipping for selected legacy invoice lines", () => {
    const saved = { invoiceName: "Product Invoice", taxRate: "6", notes: "Original notes", showDesignerDiscount: true, paid: "500", stripeLink: "https://buy.stripe.com/old", stripePaymentLinkId: "old", dueDate: "2026-11-01",
      lines: [
        { sourceId: "lamp", productId: "p", selected: true, name: "Edited lamp", room: "Bedroom", quantity: "3", quantityUnit: "count", unitPrice: "$80", retailUnitPrice: "$100", unitCost: "$65", priceUnit: "unit", shipping: "" },
        { sourceId: "excluded", selected: false, name: "Not included", quantity: "9", unitPrice: "$99" },
      ],
    };
    const original = structuredClone(saved);
    const copied = copyProductInvoiceDraft(baseDraft("$5"), saved);
    expect(copied.lines).toHaveLength(1);
    expect(copied.lines[0]).toMatchObject({ sourceId: "lamp", selected: true, name: "Edited lamp", quantity: "1", unitPrice: "$150", retailUnitPrice: "$180", unitCost: "$120", shipping: "$5", sourceAvailable: true });
    expect(copied).toMatchObject({ invoiceName: "Product Invoice (Copy)", taxRate: "6", paid: "", stripeLink: "", stripePaymentLinkId: "", dueDate: "", showDesignerDiscount: true });
    const totals = productInvoiceTotals(copied);
    expect(totals).toMatchObject({ shipping: 5, total: 164 });
    const html = buildProductInvoiceHtml(copied, totals);
    expect(html.match(/Shipping:/g)).toHaveLength(1);
    expect(html).toContain("<span>Shipping:</span><span>$5.00</span>");
    expect(html).toContain('<div class="cell right" role="cell">$150.00</div>');
    expect(html).not.toContain("Additional items & credits");
    copied.lines[0].quantity = "4";
    copied.lines[0].unitPrice = "$90";
    expect(saved).toEqual(original);
    expect(productInvoiceTotals(copied)).toMatchObject({ subtotal: 360, shipping: 5, total: 386.6 });
    expect(buildProductInvoiceHtml(copied, productInvoiceTotals(copied))).toContain("Edited lamp");
  });

  it("carries current quantities into a fresh draft and an older saved invoice", () => {
    const current = baseDraft("$5", "$150", 2);
    expect(current.lines[0]).toMatchObject({
      quantity: "2",
      procurementQuantity: { quantity: "2", quantityUnit: "count" },
    });
    const saved = baseDraft("$5");
    delete saved.lines[0].procurementQuantity;
    const original = structuredClone(saved);
    const copied = copyProductInvoiceDraft(current, saved);
    expect(copied.lines[0]).toMatchObject({
      quantity: "2",
      quantityUnit: "count",
      procurementQuantity: { quantity: "2", quantityUnit: "count" },
    });
    expect(productInvoiceTotals(copied)).toMatchObject({ subtotal: 300, shipping: 5, total: 329 });
    expect(saved).toEqual(original);
  });

  it("updates a quantity changed in Procurement while preserving an unchanged invoice-only price", () => {
    const saved = baseDraft("$5");
    saved.lines[0].unitPrice = "$80";
    saved.lines[0].quantity = "3";
    const copied = copyProductInvoiceDraft(baseDraft("$5", "$150", 2), saved);
    expect(copied.lines[0]).toMatchObject({ unitPrice: "$80", quantity: "2" });
    expect(productInvoiceTotals(copied)).toMatchObject({ subtotal: 160, shipping: 5, total: 177.8 });
  });

  it("preserves invoice-only quantity edits until the Procurement quantity changes", () => {
    const saved = baseDraft("$5");
    saved.lines[0].quantity = "3";
    const copied = copyProductInvoiceDraft(baseDraft("$5"), saved);
    expect(copied.lines[0]).toMatchObject({
      quantity: "3",
      procurementQuantity: { quantity: "1", quantityUnit: "count" },
    });
    expect(copyProductInvoiceDraft(baseDraft("$5", "$150", 2), copied).lines[0].quantity).toBe("2");
  });

  it("carries changed units together with their quantity and deselects a newly TBD item", () => {
    const saved = baseDraft();
    const current = baseDraft();
    Object.assign(current.lines[0], { quantity: "2", quantityUnit: "pair" });
    expect(copyProductInvoiceDraft(current, saved).lines[0]).toMatchObject({
      quantity: "2", quantityUnit: "pair",
      procurementQuantity: { quantity: "2", quantityUnit: "pair" },
    });
    Object.assign(current.lines[0], { quantity: "TBD", selected: false });
    expect(copyProductInvoiceDraft(current, saved).lines[0]).toMatchObject({
      quantity: "TBD", selected: false,
    });
  });

  it("keeps an invoice-only price while Procurement pricing is unchanged", () => {
    const saved = baseDraft("$5");
    saved.lines[0].unitPrice = "$80";
    const withNewShipping = copyProductInvoiceDraft(baseDraft("$12"), saved);
    expect(withNewShipping.lines[0]).toMatchObject({ unitPrice: "$80", shipping: "$12" });

    const repriced = copyProductInvoiceDraft(baseDraft("$12", "$160"), withNewShipping);
    expect(repriced.lines[0]).toMatchObject({ unitPrice: "$160", shipping: "$12" });
    expect(productInvoiceTotals(repriced)).toMatchObject({ subtotal: 160, shipping: 12, total: 184.8 });
  });

  it("uses the current Procurement quantity when the pricing basis changes to square feet", () => {
    const saved = baseDraft();
    const current = baseDraft("$5");
    Object.assign(current.lines[0], { unitPrice: "$10", priceUnit: "sq_ft", quantity: "25", quantityUnit: "square_feet" });
    const repriced = copyProductInvoiceDraft(current, saved);
    expect(repriced.lines[0]).toMatchObject({ unitPrice: "$10", priceUnit: "sq_ft", quantity: "25", quantityUnit: "square_feet" });
    expect(productInvoiceTotals(repriced).subtotal).toBe(250);
  });

  it.each([
    ["$12", "$12", 12],
    ["$0", "$0", 0],
    [null, "", 0],
  ])("updates an old shipping charge when current shipping is %s", (currentShipping, draftShipping, totalShipping) => {
    const copied = copyProductInvoiceDraft(baseDraft(currentShipping, "$150", 2), { lines: [{ sourceId: "lamp", quantity: "2", unitPrice: "$90", shipping: "$5" }] });
    expect(copied.lines[0].shipping).toBe(draftShipping);
    expect(productInvoiceTotals(copied).shipping).toBe(totalShipping);
  });

  it("retains saved shipping when the same source row now has a different product", () => {
    const copied = copyProductInvoiceDraft(baseDraft("$20"), { lines: [{ sourceId: "lamp", productId: "old-p", quantity: "2", unitPrice: "$90", shipping: "$5" }] });
    expect(copied.lines[0]).toMatchObject({ productId: "old-p", quantity: "2", shipping: "$5", sourceAvailable: false });
  });

  it("fills missing saved photos from the matching current item and preserves saved photos", () => {
    const base = baseDraft();
    const photo = "https://example.com/current-tile.jpg";
    base.lines[0].imageUrl = photo;
    for (const imageUrl of [undefined, "", "   "]) {
      const copied = copyProductInvoiceDraft(base, { lines: [{ sourceId: "lamp", productId: "p", imageUrl }] });
      expect(copied.lines[0].imageUrl).toBe(photo);
      expect(buildProductInvoiceHtml(copied, productInvoiceTotals(copied))).toContain(`src="${photo}"`);
    }
    const historical = "https://example.com/original-tile.jpg";
    expect(copyProductInvoiceDraft(base, { lines: [{ sourceId: "lamp", productId: "p", imageUrl: historical }] }).lines[0].imageUrl).toBe(historical);
    expect(copyProductInvoiceDraft(base, { lines: [{ sourceId: "lamp", productId: "different", imageUrl: "" }] }).lines[0].imageUrl).toBe("");
  });

  it("keeps saved items that no longer exist in current Procurement", () => {
    const copied = copyProductInvoiceDraft(baseDraft(), { lines: [{ sourceId: "removed", selected: true, name: "Old chair", category: "Furniture", quantity: "2", quantityUnit: "count", unitPrice: "$75" }] });
    expect(copied.lines).toHaveLength(1);
    expect(copied.lines[0]).toMatchObject({ name: "Old chair", sourceAvailable: false, unitPrice: "$75", priceUnit: "unit" });
  });

  it("recovers missing retail metadata for older invoices from the same current item", () => {
    const copied = copyProductInvoiceDraft(baseDraft(), { lines: [{ sourceId: "lamp", selected: true, name: "Saved lamp", quantity: "2", unitPrice: "$90" }] });
    expect(copied.lines[0]).toMatchObject({ name: "Saved lamp", unitPrice: "$150", retailUnitPrice: "$180", priceUnit: "unit" });
  });
});

describe("optional invoice item subtitles", () => {
  it("shows room, vendor and finish by default, including when copying older invoices", () => {
    const base = baseDraft();
    Object.assign(base.lines[0], { room: "Dining Room", vendor: "Example Vendor", finish: "Top-Grain Leather" });
    const older = copyProductInvoiceDraft(base, { lines: base.lines });
    expect(older.showItemSubtitles).toBe(true);
    const totals = productInvoiceTotals(older);
    expect(buildProductInvoiceHtml(older, totals)).toContain('<div class="muted">Dining Room - Example Vendor - Top-Grain Leather</div>');
    expect(buildProductInvoiceHtml({ ...older, showVendorNames: false }, totals)).toContain('<div class="muted">Dining Room - Top-Grain Leather</div>');
  });

  it("persists the off setting when copied and hides only the subtitle, not the room heading or amounts", () => {
    const base = baseDraft();
    Object.assign(base.lines[0], { name: "Dining Chair", room: "Dining Room", vendor: "Example Vendor", finish: "Top-Grain Leather" });
    const copied = copyProductInvoiceDraft(base, { ...base, showItemSubtitles: false });
    expect(copied.showItemSubtitles).toBe(false);
    const totals = productInvoiceTotals(copied);
    expect(totals).toEqual(productInvoiceTotals({ ...copied, showItemSubtitles: true }));
    const html = buildProductInvoiceHtml(copied, totals);
    expect(html).toContain('<div class="room-heading" role="rowheader">Dining Room</div>');
    expect(html).toContain("<strong>Dining Chair</strong>");
    expect(html).not.toContain('<div class="muted">Dining Room');
    expect(html).not.toContain("Top-Grain Leather");
    expect(html).not.toContain("Example Vendor");
  });
});

it("leaves product links off for new and older invoices, and retains an explicit setting when copying", () => {
  const base = baseDraft();
  expect(base.showProductLinks).toBe(false);
  expect(copyProductInvoiceDraft(base, { lines: [{ sourceId: "lamp" }] }).showProductLinks).toBe(false);
  expect(copyProductInvoiceDraft(base, { lines: [{ sourceId: "lamp" }], showProductLinks: true }).showProductLinks).toBe(true);
});

it.each(["Aged bronze", ""] as const)("retains and prints explicit subtitle overrides (%j) when copying", (subtitleOverride) => {
  const draft = copyProductInvoiceDraft(baseDraft(), { lines: [{ sourceId: "lamp", room: "Dining", finish: "Original finish", subtitleOverride }] });
  expect(draft.lines[0].subtitleOverride).toBe(subtitleOverride);
  const html = buildProductInvoiceHtml(draft, productInvoiceTotals(draft));
  expect(html).not.toContain("Original finish");
  expect(html.includes('<div class="muted">Aged bronze</div>')).toBe(Boolean(subtitleOverride));
});

it("keeps a saved selection connected after the first tracking edit creates a legacy ID", () => {
  const current = baseDraft();
  current.lines[0] = { ...current.lines[0], sourceId: "stable-material", materialId: "stable-material", procurementSourceId: "new-legacy-id" };
  const saved = { lines: [{ sourceId: "new-legacy-id", productId: "p", name: "Saved lamp", selected: true }] };
  const copied = copyProductInvoiceDraft(current, saved);
  expect(copied.lines[0]).toMatchObject({ sourceId: "stable-material", productId: "p", sourceAvailable: true });
});
