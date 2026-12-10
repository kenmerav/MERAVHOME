import { describe, expect, it } from "vitest";
import {
  boardCompanionFindings,
  boardFinalFinishFindings,
  type BoardFinalSelection,
} from "@/lib/boardFinalDetails";

const select = (label: string, roomId = "casita", notes?: string): BoardFinalSelection => ({
  roomId,
  label,
  notes,
  productUrl: "https://vendor.example/selected-variant",
});
const titles = (...args: Parameters<typeof boardCompanionFindings>) =>
  boardCompanionFindings(...args).map((x) => x.title);

describe("Send to Materials final-details checks", () => {
  it("finds unselected bathroom companion parts in the same room only", () => {
    const trim = select("Shower Trim");
    const other = select("Shower Rough-in Valve", "primary");
    expect(titles(trim, [trim, other])).toEqual([
      "Check shower rough-in valve",
      "Check shower drain assembly",
      "Check towel hooks",
      "Check whether a toilet is needed",
    ]);
    expect(
      titles(trim, [
        trim,
        select("Shower Rough-in Valve"),
        select("Linear Drain"),
        select("Robe Hook"),
        select("Toilet"),
      ]),
    ).toEqual([]);
    expect(titles(select("Toilet"), [select("Toilet")])).toEqual([
      "Check compatible toilet seat",
      "Check toilet paper holder",
    ]);
  });
  it("respects confirmed included components without treating sold-separately parts as included", () => {
    expect(
      titles(select("Freestanding tub", "casita", "Waste and overflow included."), []),
    ).toEqual([]);
    expect(titles(select("Kitchen Sink"), [])).toEqual(["Check sink drain / waste"]);
    expect(titles(select("Shower Trim", "casita", "Rough-in valve not included."), [])).toContain(
      "Check shower rough-in valve",
    );
    expect(titles(select("Wall-mount bathroom faucet"), [])).toEqual(["Check wall-mount rough-in"]);
  });
  it("flags bulb checks without assuming integrated fixtures need bulbs", () => {
    expect(titles(select("Picture light"), [])).toEqual(["Check bulbs or integrated LED"]);
    expect(titles(select("Integrated LED pendant"), [])).toEqual([]);
  });
  it("asks for an exact finish even when an unspecified sheen is saved", () => {
    const item = select("Sconce");
    for (const finish of ["", "TBD", "Satin", "Brass or Nickel"]) {
      expect(boardFinalFinishFindings({ item, finish })).toMatchObject([
        { title: "Color / finish not confirmed" },
      ]);
    }
    expect(boardFinalFinishFindings({ item: select("Shower Rough-in Valve"), finish: "" })).toEqual(
      [],
    );
  });
  it("flags a finish disagreement only for the same linked variant or the cached exact photo", () => {
    const item = select("Towel bar");
    const shared = { item, catalogUrl: item.productUrl, catalogFinish: "Polished Nickel" };
    expect(boardFinalFinishFindings({ ...shared, finish: "Brushed Nickel" })).toMatchObject([
      { title: "Possible finish mismatch" },
    ]);
    expect(
      boardFinalFinishFindings({
        ...shared,
        catalogUrl: "https://vendor.example/other",
        finish: "Brushed Nickel",
      }),
    ).toEqual([]);
    expect(
      boardFinalFinishFindings({ ...shared, catalogFinish: "Flat Black", finish: "Matte Black" }),
    ).toEqual([]);
    expect(
      boardFinalFinishFindings({ ...shared, finish: "Polished Nickel", cachedPhotoMismatch: true }),
    ).toMatchObject([{ title: "Possible photo / finish mismatch" }]);
  });
});
