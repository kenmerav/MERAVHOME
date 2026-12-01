import { describe, expect, it } from "vitest";
import { normalizeExtensionBoardState } from "@/lib/extensionBoardState";
import { extensionMaterialCategory } from "@/lib/extensionDestination";
import { toProductCategory } from "@/lib/roomTemplates";
import { parseExtensionSelectionReview } from "@/lib/extensionSelectionReview";
import { roomDetailValue, updateRoomDetail } from "@/lib/roomDesignDetails";
import {
  legacyExtensionCustomItem,
  legacyExtensionRoomItems,
  placeLegacyExtensionSelection,
  verifyLegacyExtensionItem,
} from "@/lib/extensionLegacyRoomImport.server";
import type { ExtensionImportLayer } from "@/lib/extensionRoomBoardImport";

const kitchen = { id: "kitchen", name: "Kitchen" };
const bath = { id: "bath", name: "Bathroom" };
const rooms = [kitchen, bath];
const note = { id: "note", type: "text", x: 2, y: 4, width: 200, height: 60, zIndex: 1 } as const;
const product = {
  id: "product-1", name: "K-7570", vendor: "Kohler", finish: "White", sku: "K-7570",
  dimensions: "30 × 18 in", price: "895", quantity: null,
  sourcePageUrl: "https://example.com/K-7570", imageUrl: "https://example.com/new.png",
  originalImageUrl: "https://example.com/original.png",
};
const layer = {
  type: "image", width: 250, height: 180, productId: product.id, productName: product.name,
  src: product.imageUrl, originalSrc: product.originalImageUrl, link: product.sourcePageUrl,
  materialCategory: extensionMaterialCategory("Sink", product.name, product.sourcePageUrl),
} as const;
const board = () => normalizeExtensionBoardState<ExtensionImportLayer>({
  selectedPageId: "bath-page", presentationSettings: { layout: "custom" }, comments: [{ text: "Keep" }],
  pages: [
    { id: "kitchen-page", title: "Kitchen concept", roomId: kitchen.id, elements: [note], presentationVisible: true },
    { id: "bath-page", title: "Bathroom", roomId: bath.id, elements: [note], hidden: true },
  ],
});
type Board = ReturnType<typeof board>;
const scope = (value: Board) => ({ board: value, room: kitchen, rooms });
const sink = (value: Board) => legacyExtensionRoomItems(scope(value)).find((item) => item.id === "sink")!;
const save = (value: Board, overrides: Partial<Parameters<typeof placeLegacyExtensionSelection>[0]> = {}) =>
  placeLegacyExtensionSelection({
    ...scope(value), itemKey: "sink", itemRevision: sink(value).revision, product, layer,
    placement: () => ({ x: 300, y: 150 }), ...overrides,
  });
const existingSink = (changes: Record<string, unknown> = {}) => ({
  ...layer, id: "manual-sink", label: "Sink", x: 42, y: 84, width: 120, height: 90, zIndex: 7,
  productId: "old-product", productName: "Previous sink", notes: "Keep the installation note",
  materialRoomId: kitchen.id, materialQuantity: 1,
  ...changes,
});

describe("extension room items for existing projects", () => {
  it("puts a cryptic product into Kitchen → Sink and Plumbing without touching another room", () => {
    const original = board();
    const saved = save(original);
    expect(toProductCategory(layer.materialCategory)).toBe("Plumbing");
    expect(saved.board.pages[0].elements).toEqual([note, expect.objectContaining({
      label: "Sink", productName: "K-7570", materialCategory: "Plumbing", materialRoomId: kitchen.id,
      materialQuantity: null, materialQuantityTbd: true,
    })]);
    expect(saved.board.pages[1]).toEqual(original.pages[1]);
    expect(saved.board.comments).toEqual(original.comments);
    expect(saved.board.presentationSettings).toEqual(original.presentationSettings);
    expect(saved.board.selectedPageId).toBe(original.selectedPageId);
    expect(original.pages[0].elements).toEqual([note]);
  });

  it("reuses a unique existing item while preserving its geometry, manual notes and exclusions", () => {
    const original = board();
    original.pages[0].elements.push(existingSink({ materialExcludeFromMaterials: true }));
    expect(sink(original)).toMatchObject({ filled: true, productName: "Previous sink" });
    const saved = save(original);
    expect(saved.replaced).toBe(true);
    expect(saved.board.pages[0].elements).toHaveLength(2);
    expect(saved.board.pages[0].elements[1]).toMatchObject({
      id: "manual-sink", x: 42, y: 84, width: 120, height: 90, zIndex: 7,
      notes: "Keep the installation note", materialExcludeFromMaterials: true, productId: product.id,
    });
  });

  it("keeps a same-product custom image and category, and updates one stable board item", () => {
    const first = save(board());
    const target = first.board.pages[0].elements[1];
    Object.assign(target, { src: "https://example.com/manual-cutout.png", materialCategory: "Hardware" });
    const saved = save(first.board);
    expect(saved.layerId).toBe(first.layerId);
    expect(saved.board.pages[0].elements).toHaveLength(2);
    expect(saved.board.pages[0].elements[1]).toMatchObject({
      src: "https://example.com/manual-cutout.png", materialCategory: "Hardware",
    });
  });

  it("rejects stale item revisions while allowing unrelated room edits", () => {
    const first = save(board()).board;
    const revision = sink(first).revision;
    const unrelated = structuredClone(first);
    unrelated.pages[1].title = "Updated bathroom title";
    expect(() => verifyLegacyExtensionItem(scope(unrelated), "sink", revision)).not.toThrow();
    first.pages[0].elements[1].notes = "New installation decision";
    expect(() => save(first, { itemRevision: revision })).toThrow("changed in Studio");
  });

  it("does not guess between two existing Sink items", () => {
    const original = board();
    original.pages[0].elements.push(existingSink(), existingSink({ id: "second-sink" }));
    expect(sink(original).blockedReason).toContain("More than one Sink");
    expect(() => save(original)).toThrow("More than one Sink");
    expect(original.pages[0].elements).toHaveLength(3);
  });

  it("does not follow an imported sink onto a page reassigned to a different room", () => {
    const original = save(board()).board;
    original.pages[0].roomId = bath.id;
    original.pages[0].title = "Kitchen";
    expect(sink(original).blockedReason).toContain("room assignment changed");
    expect(() => save(original)).toThrow("room assignment changed");
  });

  it("uses exact room titles only when there is no explicit room assignment", () => {
    const original = board();
    Object.assign(original.pages[0], { roomId: null, title: "Kitchen" });
    original.pages[0].elements.push(existingSink());
    expect(save(original).page.id).toBe("kitchen-page");
    original.pages[0].roomId = bath.id;
    expect(() => save(original)).toThrow("room assignment changed");
  });

  it("creates a room page without replacing any other board content", () => {
    const original = board();
    original.pages = original.pages.slice(1);
    const saved = save(original);
    expect(saved.board.pages[0]).toEqual(original.pages[0]);
    expect(saved.board.pages[1]).toMatchObject({ title: "Kitchen", roomId: kitchen.id });
    expect(saved.board.pages[1].elements).toHaveLength(1);
  });

  it("supports bounded custom item names without a placeholder write", () => {
    const original = board();
    const created = legacyExtensionCustomItem(scope(original), "Prep sink");
    expect(created.item).toMatchObject({ label: "Prep sink", filled: false });
    expect(legacyExtensionRoomItems(scope(original)).some((item) => item.id === created.item.id)).toBe(false);
    expect(original.pages[0].elements).toEqual([note]);
    const saved = save(original, { itemKey: created.item.id, itemRevision: created.item.revision });
    expect(legacyExtensionRoomItems(scope(saved.board))).toContainEqual(expect.objectContaining({
      id: created.item.id, label: "Prep sink", filled: true,
    }));
    expect(legacyExtensionCustomItem(scope(saved.board), "Prep sink").added).toBe(false);
    expect(() => legacyExtensionCustomItem(scope(original), "x".repeat(81))).toThrow("80 characters");
    expect(() => verifyLegacyExtensionItem(scope(original), "custom:invalid=", "any")).toThrow("no longer available");
  });

  it("preserves captured but unreviewed purchase details without marking the item approved", () => {
    const review = parseExtensionSelectionReview({
      quantityUnit: "each", confirmed: false,
      purchase: { unitPrice: "895.00", priceUnit: "each", priceType: "Retail", sellingUnit: "each", priceSource: product.sourcePageUrl },
    }, null);
    const saved = save(board(), { product: { ...product, price: "", review } });
    expect(saved.board.pages[0].elements[1]).toMatchObject({
      materialQuantity: null, materialQuantityTbd: true, finish: "White", price: null,
      extensionRoomSelection: { reviewed: false, purchase: { unitPrice: "$895.00" } },
    });
    expect(sink(saved.board).reviewed).toBe(false);
  });

  it("requires Studio review for versioned or hidden existing items", () => {
    const original = board();
    original.pages[0].elements.push(existingSink({ designAccuracySourceId: "decision-1" }));
    expect(() => save(original)).toThrow("versioned selection");
    original.pages[0].elements[1] = existingSink();
    original.pages[0].hidden = true;
    expect(() => save(original)).toThrow("hidden or declined");
  });

  it("keeps installation defaults while a replacement's product-specific approvals await review", () => {
    const original = board();
    const decisions: Record<string, string> = {
      "Installation location / reference": "Kitchen north wall, A4.2",
      "Installation surface": "Tile",
      "Tile installation area": "Kitchen backsplash",
      "Tile layout": "Running bond",
      "Tile lay direction": "Horizontal",
      "Grout color": "Warm gray",
      "Grout joint width": "1/8 inch",
      "Grout product": "Mapei Ultracolor Plus FA",
      "Installation notes": "Align with countertop centerline",
      "Tile sample / lot": "Approved sample",
      "Manufacturer-listed tile use": "Suitable for the previously selected product",
    };
    let notes = "Keep this general note";
    for (const [key, value] of Object.entries(decisions)) notes = updateRoomDetail(notes, key, value);
    original.pages[0].elements.push(existingSink({ label: "Backsplash", materialCategory: "Tile & Stone", notes }));
    const item = legacyExtensionRoomItems(scope(original)).find((item) => item.id === "backsplash")!;
    const review = parseExtensionSelectionReview({
      quantityUnit: item.quantityUnit, confirmed: false,
      installationLocation: item.installationLocation,
      // The popup carries room installation decisions forward but asks for
      // fresh product-specific suitability/sample verification.
      tile: { ...item.tile, suitability: "", sample: "" }, surface: "Tile",
    }, null);
    const saved = save(original, {
      itemKey: item.id, itemRevision: item.revision,
      product: { ...product, name: "Backsplash tile", review },
    });
    const savedNotes = saved.board.pages[0].elements[1].notes;
    for (const [key, value] of Object.entries(decisions)) {
      expect(roomDetailValue(savedNotes, key)).toBe(
        ["Tile sample / lot", "Manufacturer-listed tile use"].includes(key) ? "" : value,
      );
    }
    expect(savedNotes).toContain("Keep this general note");
  });
});
