import { describe, expect, it } from "vitest";
import { buildProductInvoiceHtml, makeProductInvoiceDraft, productInvoiceTotals } from "@/components/ProductInvoiceCreator";

function makeInvoice() {
  const draft = makeProductInvoiceDraft({ projectName: "Project", clientName: "Client", defaultTaxRate: "0", onlyApproved: false, items: [] });
  const line = { productId: null, selected: true, approvalStatus: "approved", vendor: "Vendor", category: "Furniture", imageUrl: "", productUrl: "", finish: "", dimensions: "", sku: "", quantity: "1", quantityUnit: "count" as const, unitPrice: "$10", retailUnitPrice: "$10", priceUnit: "unit" as const, unitCost: "", shipping: "" };
  draft.lines = [
    { ...line, sourceId: "a", name: "Bedroom lamp", room: "Bedroom" },
    { ...line, sourceId: "b", name: "Kitchen table", room: "Kitchen" },
    { ...line, sourceId: "c", name: "Bedroom chair", room: " bedroom " },
    { ...line, sourceId: "d", name: "Unassigned item", room: "" },
    { ...line, sourceId: "e", name: "Excluded item", room: "Bedroom", selected: false },
  ];
  return draft;
}

describe("product invoice rooms", () => {
  it("groups selected items by room and keeps unassigned items last", () => {
    const draft = makeInvoice();
    const before = structuredClone(draft);
    const totals = productInvoiceTotals(draft);
    const html = buildProductInvoiceHtml(draft, totals);
    expect(html.match(/class="room-heading"/g)).toHaveLength(3);
    const positions = ["Bedroom</div>", "Bedroom lamp", "Bedroom chair", "Kitchen</div>", "Kitchen table", "Unassigned</div>", "Unassigned item"].map((s) => html.indexOf(s));
    expect(positions.every((position) => position >= 0)).toBe(true);
    expect(positions).toEqual([...positions].sort((a, b) => a - b));
    expect(html).not.toContain("Excluded item");
    expect(html).toContain("$40.00");
    expect(draft).toEqual(before);
  });

  it("escapes room headings and handles an empty invoice", () => {
    const draft = makeInvoice();
    draft.lines = [{ ...draft.lines[0], room: "<Kitchen & Dining>" }];
    expect(buildProductInvoiceHtml(draft, productInvoiceTotals(draft))).toContain("&lt;Kitchen &amp; Dining&gt;</div>");
    draft.lines = [];
    expect(buildProductInvoiceHtml(draft, productInvoiceTotals(draft))).toContain("No products selected");
  });
});

it("omits invoice-only fields from an estimate, including an existing Stripe link", () => {
  const draft = {
    ...makeInvoice(),
    invoiceName: "Prior invoice title",
    dueDate: "2027-04-05",
    terms: "Due upon receipt",
    paid: "12",
    stripeLink: "https://buy.stripe.com/example",
    notes: "Private invoice instructions",
  };
  const totals = productInvoiceTotals(draft);
  const html = buildProductInvoiceHtml(draft, totals, "estimate", "Option A & B <pending>");
  expect(html).toContain("PRODUCT ESTIMATE");
  expect(html).toContain("Option A &amp; B &lt;pending&gt;");
  expect(html).toContain("Estimated Total:</strong><strong class=\"total\">$40.00");
  expect(html).not.toMatch(/stripe\.com|Prior invoice title|Private invoice instructions|4\/5\/2027|\$12\.00|\$28\.00|class="pay"/);
  expect(buildProductInvoiceHtml(draft, totals)).toContain(draft.stripeLink);
});

it("links estimate product titles only when opted in and the URL is a safe product link", () => {
  const draft = makeInvoice();
  draft.lines[0] = { ...draft.lines[0], name: "Lamp & Shade", productUrl: "https://vendor.example/lamp?color=white&size=m" };
  draft.lines[1] = { ...draft.lines[1], productUrl: "javascript:alert(1)" };
  draft.lines[2] = { ...draft.lines[2], productUrl: "https://private:password@vendor.example/chair" };
  const totals = productInvoiceTotals(draft);
  const linked = buildProductInvoiceHtml(draft, totals, "estimate", "", true);
  expect(linked).toContain('<strong><a class="product-title-link" href="https://vendor.example/lamp?color=white&amp;size=m" target="_blank" rel="noopener noreferrer">Lamp &amp; Shade</a></strong>');
  expect(linked.match(/<a class="product-title-link"/g)).toHaveLength(1);
  expect(linked).not.toMatch(/javascript:|private:password/);
  expect(buildProductInvoiceHtml(draft, totals, "estimate")).toContain("<strong>Lamp &amp; Shade</strong>");
  expect(buildProductInvoiceHtml(draft, totals)).not.toContain("https://vendor.example");
});

it.each(["invoice", "estimate"] as const)("uses an escaped custom subtitle or an explicit blank on the %s", (mode) => {
  const draft = makeInvoice();
  draft.lines[0] = { ...draft.lines[0], finish: "Original finish", subtitleOverride: "  Patina & linen <sample>  " };
  draft.lines[1] = { ...draft.lines[1], finish: "Hidden finish", subtitleOverride: "" };
  draft.lines[2] = { ...draft.lines[2], finish: "Automatic finish" };
  const totals = productInvoiceTotals(draft);
  const html = buildProductInvoiceHtml(draft, totals, mode);
  expect(html).toContain("<strong>Bedroom lamp</strong>");
  expect(html).toContain('<div class="muted">Patina &amp; linen &lt;sample&gt;</div>');
  expect(html).toContain("Automatic finish");
  expect(html).not.toMatch(/Original finish|Hidden finish/);
  expect(buildProductInvoiceHtml({ ...draft, showItemSubtitles: false }, totals, mode)).not.toContain("Patina");
  delete draft.lines[0].subtitleOverride;
  expect(buildProductInvoiceHtml(draft, totals, mode)).toContain("Original finish");
});
