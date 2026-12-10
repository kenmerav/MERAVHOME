import { describe, expect, it } from "vitest";
import {
  boardReviewFindings,
  isSampleCandidate,
  nextSampleStatuses,
  sampleRequestDraft,
  sampleVariant,
  sampleVendorRoutes,
  type SampleRequest,
  type SampleSelection,
} from "../src/lib/boardSampleReview";
const tile: SampleSelection = {
  id: "tile",
  category: "Shower wall tile",
  productName: "Rework",
  vendor: "TileBar",
  sku: "RWK01",
  finish: "Bone Matte",
  state: "locked",
  url: "https://www.tilebar.com/rework.html?color=bone",
  quantity: 91,
  quantityUnit: "sq ft",
};
describe("board sample review", () => {
  it("dedupes the same exact variant across marketing URLs and preserves variants on the same SKU", () => {
    const first = sampleVariant(tile)!;
    expect(
      sampleVariant({ ...tile, url: "https://tilebar.com/rework.html?utm_source=email" })
        ?.source_key,
    ).toBe(first.source_key);
    expect(sampleVariant({ ...tile, finish: "Graphite Matte" })?.source_key).not.toBe(
      first.source_key,
    );
    expect(sampleVariant({ ...tile, selectedSize: "4×4" })?.source_key).not.toBe(first.source_key);
  });
  it("refuses a missing SKU, non-specific finish or unsafe URL", () => {
    for (const patch of [
      { sku: "" },
      { finish: "Polished" },
      { finish: "TBD" },
      { url: "javascript:alert(1)" },
      { url: "https://user:pass@tilebar.com" },
    ])
      expect(sampleVariant({ ...tile, ...patch })).toBeNull();
  });
  it("reports missing specs and catalog finish conflicts without treating them as confirmed", () => {
    const [r] = boardReviewFindings([{ ...tile, quantity: null }], "room", [], () => ({
      product_url: tile.url,
      finish: "Graphite Matte",
    }));
    expect(r.item).toContain("Confirm quantity.");
    expect(r.tile.length).toBeGreaterThan(0);
    expect(r.final.map((f) => f.title)).toContain("Possible finish mismatch");
  });
  it("checks actual same-room companion selections before warning", () => {
    const shower = { ...tile, category: "Shower system", productName: "Shower trim" };
    const [first] = boardReviewFindings([shower], "r");
    expect(first.final.map((f) => f.title)).toContain("Check shower rough-in valve");
    const [checked] = boardReviewFindings([shower], "r", [
      { roomId: "r", label: "Shower rough-in valve" },
    ]);
    expect(checked.final.map((f) => f.title)).not.toContain("Check shower rough-in valve");
  });
  it("never prioritizes fixture consumables as finish samples or spoofed vendor hosts", () => {
    expect(isSampleCandidate({ ...tile, category: "Tile-in shower drain" })).toBe(false);
    expect(sampleVendorRoutes(sampleVariant(tile)!).materialBank).toBe(
      "https://www.materialbank.com/",
    );
    expect(
      sampleVendorRoutes(sampleVariant({ ...tile, url: "https://notilebar.com/rework" })!)
        .materialBank,
    ).toBeNull();
  });
  it("keeps product and sample SKUs distinct and requires receipt before in-transit becomes on hand", () => {
    const row = { ...sampleVariant(tile)!, sample_sku: "SWATCH-11" } as SampleRequest;
    expect(sampleRequestDraft([row])).toContain("product SKU RWK01 | sample SKU SWATCH-11");
    expect(nextSampleStatuses("approved")).not.toContain("received");
    expect(nextSampleStatuses("in_transit")).toEqual(["received"]);
    expect(nextSampleStatuses("received")).toEqual(["on_hand"]);
  });
});
