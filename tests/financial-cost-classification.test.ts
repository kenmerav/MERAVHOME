import { describe, expect, it } from "vitest";
import {
  classifyDirectCost,
  summarizeClassifiedCosts,
  type CostClassification,
} from "../src/lib/financialCostClassification";
import type { DirectCost } from "../src/lib/projectProfitability";

const cost = (id: string, category: DirectCost["category"], amount: number): DirectCost => ({
  id,
  date: "2026-06-12",
  category,
  amount,
  vendor: "Verified supplier",
  reference: "Invoice source",
});
const classification = (
  cost_id: string,
  bucket: CostClassification["bucket"],
  details: CostClassification["details"] = {},
): CostClassification => ({
  report_year: 2026,
  cost_id,
  bucket,
  source: "Verified actual line-item source",
  details,
  created_at: "2026-12-31",
  updated_at: "2026-12-31",
});
describe("annual expense category allocations", () => {
  it("keeps ambiguous merchandise unclassified rather than guessing", () => {
    expect(classifyDirectCost(cost("a", "Products & materials", 370))).toMatchObject({
      status: "unclassified",
      allocations: [{ bucket: "other_unclassified", amount: 370 }],
    });
  });
  it("allocates verified furniture and construction separately without increasing direct costs", () => {
    const costs = [
      cost("furn", "Products & materials", 700),
      cost("wall", "Products & materials", 1000),
    ];
    const original = JSON.stringify(costs);
    const s = summarizeClassifiedCosts(2026, costs, [
      classification("furn", "furniture"),
      classification("wall", "construction_materials"),
    ]);
    expect(s.buckets).toMatchObject({
      furniture: 700,
      construction_materials: 1000,
      other_unclassified: 0,
    });
    expect(s.netTotal).toBe(1700);
    expect(JSON.stringify(costs)).toBe(original);
  });
  it("splits a mixed merchandise invoice into exact furniture, built-in fixtures, and separate freight cents", () => {
    const c = cost("mixed", "Products & materials", 965);
    const s = summarizeClassifiedCosts(
      2026,
      [c],
      [
        classification("mixed", "other_unclassified", {
          allocations: [
            { bucket: "furniture", amount: 600.43 },
            { bucket: "construction_materials", amount: 159.57 },
            { bucket: "freight_receiving_install", amount: 205 },
          ],
        }),
      ],
    );
    expect(s.buckets).toMatchObject({
      furniture: 600.43,
      construction_materials: 159.57,
      freight_receiving_install: 205,
      other_unclassified: 0,
    });
    expect(s.netTotal).toBe(965);
  });
  it("falls back to full unclassified amount and flags invalid or partial allocations", () => {
    const c = cost("mixed", "Products & materials", 1000);
    const r = classifyDirectCost(
      c,
      classification("mixed", "furniture", { allocations: [{ bucket: "furniture", amount: 900 }] }),
    );
    expect(r.status).toBe("invalid");
    expect(r.issue).toContain("does not equal");
    expect(r.allocations).toEqual([{ bucket: "other_unclassified", amount: 1000 }]);
    expect(
      classifyDirectCost(
        c,
        classification("mixed", "furniture", {
          allocations: [{ bucket: "furniture", amount: 1000.001 }],
        }),
      ).status,
    ).toBe("invalid");
    expect(
      classifyDirectCost(
        c,
        classification("mixed", "furniture", {
          allocations: [
            { bucket: "furniture", amount: 1100 },
            { bucket: "other_unclassified", amount: -100 },
          ],
        }),
      ).status,
    ).toBe("invalid");
  });
  it("classifies exact source categories automatically and treats signed vendor credits as reductions", () => {
    const costs = [
      cost("design", "Outsourced design / Blue Sky", 75),
      cost("freight", "Freight", 2.5),
      cost("receive", "Receiving & storage", 1.25),
      cost("install", "Installation", 5),
      cost("fee", "Payment processing", 3.1),
      cost("refund", "Vendor credit", 125),
    ];
    const s = summarizeClassifiedCosts(2026, costs, [
      classification("refund", "other_unclassified", {
        allocations: [
          { bucket: "furniture", amount: -100 },
          { bucket: "freight_receiving_install", amount: -25 },
        ],
      }),
    ]);
    expect(s.buckets).toMatchObject({
      furniture: -100,
      outsourced_design: 75,
      freight_receiving_install: -16.25,
      payment_processing: 3.1,
    });
    expect(s.netTotal).toBe(-38.15);
    expect(s.issues).toHaveLength(0);
  });
  it("does not use classifications from a different year", () => {
    const c = cost("furn", "Products & materials", 90);
    const result = summarizeClassifiedCosts(
      2026,
      [c],
      [{ ...classification("furn", "furniture"), report_year: 2025 }],
    );
    expect(result.buckets).toMatchObject({ furniture: 0, other_unclassified: 90 });
  });
});
