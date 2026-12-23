import { describe, expect, it } from "vitest";
import { assertInvoiceProductsLinked, reconcileInvoiceProducts, unlinkedInvoiceProducts } from "@/lib/procurementInvoiceLinks";

const items = [
  { id: "coffee-table", room_product: { product: { id: "salvador" } } },
  { id: "rug", room_product: { product: { id: "mayla" } } },
];
const lines = [
  { sourceId: "coffee-table", productId: "salvador", name: "Salvador" },
  { sourceId: "rug", productId: "mayla", name: "Mayla" },
];
describe("product invoice links", () => {
  it("accepts exact linked items and ignores excluded products and separate fees", () => {
    expect(unlinkedInvoiceProducts([...lines, { selected: false, sourceId: "excluded" }], items)).toEqual([]);
    expect(() => assertInvoiceProductsLinked([], [])).not.toThrow();
  });
  it("catches the Moore regression: invoice-only rows, even if product names exist", () => {
    const synthetic = [{ sourceId: "moore-revision-salvador", productId: null, name: "Salvador" }, { sourceId: "moore-revision-mayla", productId: null, name: "Mayla" }];
    expect(unlinkedInvoiceProducts(synthetic, items).map(line => line.name)).toEqual(["Salvador", "Mayla"]);
    expect(() => assertInvoiceProductsLinked(synthetic, items)).toThrow("Salvador, Mayla");
  });
  it("rejects a reselected product, missing row, or duplicate reference", () => {
    expect(unlinkedInvoiceProducts(lines, [])).toHaveLength(2);
    expect(unlinkedInvoiceProducts([{...lines[0], productId: "different"}], items)).toHaveLength(1);
    expect(unlinkedInvoiceProducts([lines[0], lines[0]], items)).toHaveLength(1);
  });
});

it("keeps the same material visible when editing creates a legacy tracking ID", () => {
  const beforeEdit = [{ id: "material", material: { id: "material" }, room_product: { product: { id: "salvador" } } }];
  const afterEdit = [{ id: "tracking-record", material: { id: "material" }, room_product: { product: { id: "salvador" } } }];
  const invoice = [{ sourceId: "material", productId: "salvador", name: "Salvador" }];
  expect(unlinkedInvoiceProducts(invoice, beforeEdit)).toEqual([]);
  expect(unlinkedInvoiceProducts(invoice, afterEdit)).toEqual([]);
  expect(reconcileInvoiceProducts(invoice, afterEdit).matchedIds).toEqual(new Set(["tracking-record"]));
  expect(unlinkedInvoiceProducts([{...invoice[0], sourceId: "tracking-record"}], afterEdit)).toEqual([]);
  expect(unlinkedInvoiceProducts([...invoice, {...invoice[0], sourceId: "tracking-record"}], afterEdit)).toHaveLength(1);
  expect(unlinkedInvoiceProducts(invoice, [{...afterEdit[0], room_product:{product:{id:"new-product"}}}])).toHaveLength(1);
});
