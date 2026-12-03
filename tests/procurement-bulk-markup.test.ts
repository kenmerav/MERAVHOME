import { describe, expect, it } from "vitest";
import { procurementMarkupPlan, procurementMarkupTargets } from "@/lib/procurementBulkMarkup";
import type { QuotedPricing } from "@/lib/money";

const product = {
  id: "shared", name: "Tile", retail_price: "$12.50", price: "$12.50",
  unit_cost: "$10.00", markup_percent: null,
};
const quote: QuotedPricing = {
  retail: 2346.50, cost: 2100, shipping: 50, markupPercent: null, markupBasis: "retail_price",
};
const row = (id: string, total: number, pricing: QuotedPricing | null) => ({
  material: { id, quoted_line_total: total, quoted_line_pricing: pricing, quantity: 223 },
  room_product: { product },
});

describe("Set Markup for All Shown", () => {
  it("updates each saved Total without changing the shared product, quantity, cost, or shipping", () => {
    const first = row("floor", 2346.50, quote);
    const second = row("shower", 500, { ...quote, retail: 500 });
    const plan = procurementMarkupPlan(procurementMarkupTargets([first, second, first]), "retail_price", 10);
    expect(plan).toHaveLength(2);
    expect(plan[0]).toMatchObject({
      kind: "total", id: "floor", total: 2581.15, previousTotal: 2346.50,
      pricing: { retail: 2346.50, cost: 2100, shipping: 50, markupPercent: 10, markupBasis: "retail_price" },
    });
    expect(plan[0]).not.toHaveProperty("patch");
    expect(plan[0]).not.toHaveProperty("quantity");
    expect(first.material.quantity).toBe(223);
    expect(plan[1]).toMatchObject({ id: "shower", total: 550 });
  });

  it("uses the original base when reapplied, and can switch to cost without compounding", () => {
    const targets = procurementMarkupTargets([row("floor", 2581.15, { ...quote, markupPercent: 10 })]);
    expect(procurementMarkupPlan(targets, "retail_price", 10)[0]).toMatchObject({ total: 2581.15 });
    expect(procurementMarkupPlan(targets, "our_price", 10)[0]).toMatchObject({ total: 2310, pricing: { markupBasis: "our_price" } });
    expect(procurementMarkupPlan(targets, "retail_price", 0)[0]).toMatchObject({ total: 2346.50 });
  });

  it("skips a Total without the selected base rather than using a catalog rate or client price", () => {
    const targets = procurementMarkupTargets([row("legacy", 600, null), row("retail-only", 500, { ...quote, cost: null })]);
    expect(procurementMarkupPlan(targets, "our_price", 10)).toEqual([]);
    expect(procurementMarkupPlan(targets, "retail_price", 10)).toHaveLength(1);
  });

  it("deduplicates ordinary catalog prices separately and still works for a mixed view", () => {
    const ordinary = { room_product: { product } };
    const plan = procurementMarkupPlan(procurementMarkupTargets([ordinary, ordinary, row("floor", 2346.50, quote)]), "retail_price", 10);
    expect(plan).toHaveLength(2);
    expect(plan[0]).toMatchObject({ kind: "catalog", id: "shared", patch: { price: "$13.75", markup_percent: 10 } });
    expect(plan[1]).toMatchObject({ kind: "total", id: "floor", total: 2581.15 });
  });
});
