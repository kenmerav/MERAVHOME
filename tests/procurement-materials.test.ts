import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { materialVisibleInProcurement } from "@/lib/materialSelection";
import { staleSpecBookMaterialIds } from "@/lib/specBookSources";

const state = vi.hoisted(() => ({ materials: [] as any[], legacy: [] as any[], invoiceWrites: [] as any[] }));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    auth: { getSession: async () => ({ data: { session: { access_token: "test-token" } } }) },
    from: (table: string) => {
      if (table === "financial_invoices") {
        return { insert: (data: any) => {
          state.invoiceWrites.push(data);
          return { select: () => ({ single: async () => ({ data: { id: "saved" }, error: null }) }) };
        } };
      }
      let nonNullField: string | null = null;
      const query: any = {
        select: () => query,
        order: () => query,
        not: (field: string) => {
          nonNullField = field;
          return query;
        },
        range: async (from: number, to: number) => {
          const rows = table === "material_items" ? state.materials : state.legacy;
          const filtered = nonNullField ? rows.filter((row) => row[nonNullField!] != null) : rows;
          return { data: structuredClone(filtered.slice(from, to + 1)), error: null };
        },
      };
      return query;
    },
  },
}));
import { db } from "@/lib/db";

const room = { id: "bath", name: "Guest Bathroom", project: { id: "project", name: "Kaufman" } };
function material(id: string, patch: any = {}) {
  return {
    id,
    room_id: room.id,
    room,
    project_id: "project",
    item_label: "Sink",
    client_product_name: "Guest Bathroom Sink",
    category: "Plumbing",
    is_required: false,
    not_needed: false,
    product_id: null,
    product: null,
    product_url: null,
    quantity: null,
    ordered: false,
    ...patch,
  };
}
beforeEach(() => {
  state.materials = [];
  state.legacy = [];
  state.invoiceWrites = [];
});
afterEach(() => vi.unstubAllGlobals());

describe("Materials flowing into Procurement", () => {
  it("omits items without a product because they are not shown in the Spec Book", async () => {
    state.materials = [
      material("linked", { product_url: "https://on.ltk.com/selection" }),
      material("for-later", { item_label: "Toilet" }),
    ];
    const items = await db.listProcurement();
    expect(items).toEqual([]);
  });

  it("keeps untouched room-template suggestions and not-needed items out, while showing a manually selected template item", async () => {
    state.materials = [
      material("untouched", { is_required: true }),
      material("dismissed", { not_needed: true, product_url: "https://vendor.example/toilet" }),
      material("chosen-template", {
        is_required: true,
        product_url: "https://vendor.example/sink",
        product_id: "sink",
        product: { id: "sink", name: "Sink" },
      }),
      material("no-room", { room: null }),
    ];
    expect((await db.listProcurement()).map((item) => item.material?.id)).toEqual([
      "chosen-template",
    ]);
  });

  it("preserves product-invoice source IDs, quantities and tracking for existing catalog selections", async () => {
    const product = { id: "product", name: "Toilet", price: "$250" };
    state.materials = [material("existing", { product_id: product.id, product, quantity: 4, ordered: true, received: true })];
    state.legacy = [
      {
        id: "invoice-source",
        ordered: true,
        received: true,
        room_product: {
          id: "room-product",
          product_id: product.id,
          room_id: room.id,
          product,
          room,
          approval_status: "approved",
        },
      },
    ];
    const items = await db.listProcurement();
    expect(items[0]).toMatchObject({
      id: "invoice-source",
      ordered: true,
      received: true,
      material: { id: "existing", quantity: 4 },
      room_product: { product, approval_status: "approved" },
    });
    expect(state.materials[0].quantity).toBe(4);
  });

  it("keeps unchecked Materials statuses even if the legacy row is still checked", async () => {
    const product = { id: "product", name: "Lamp" };
    state.materials = [material("current", {
      product_id: product.id, product, ordered: false, received: false, installed: false,
    })];
    state.legacy = [{
      id: "legacy", ordered: true, received: true, installed: true,
      room_product: { product_id: product.id, room_id: room.id, product, room },
    }];
    expect((await db.listProcurement())[0]).toMatchObject({
      id: "legacy", material: { id: "current" }, ordered: false, received: false, installed: false,
    });
    Object.assign(state.materials[0], { ordered: undefined, received: undefined, installed: undefined });
    expect((await db.listProcurement())[0]).toMatchObject({
      ordered: true, received: true, installed: true,
    });
  });

  it("keeps availability on its material selection when the same catalog product is used twice", async () => {
    const product = { id: "product", name: "Lamp" };
    state.materials = [
      material("unavailable", { product_id: product.id, product, availability: { out_of_stock: true } }),
      material("unflagged", { product_id: product.id, product }),
    ];
    expect((await db.listProcurement()).map((item) => ({
      id: item.material?.id, outOfStock: item.out_of_stock,
    }))).toEqual([
      { id: "unavailable", outOfStock: true },
      { id: "unflagged", outOfStock: false },
    ]);
  });

  it("shows private procurement notes and preserves an intentional clear over older notes", async () => {
    const product = { id: "product", name: "Lamp" };
    state.materials = [
      material("delayed", { product_id: product.id, product, procurement_notes: "Old note", availability: { out_of_stock: true, notes: "Ships mid-March" } }),
      material("cleared", { product_id: product.id, product, procurement_notes: "Old note", availability: { out_of_stock: false, notes: "" } }),
      material("older", { product_id: product.id, product, procurement_notes: "Existing note" }),
    ];
    expect((await db.listProcurement()).map((item) => item.notes)).toEqual(["Ships mid-March", "", "Existing note"]);
  });

  it("includes a newly added item beyond the first database page", async () => {
    state.materials = Array.from({ length: 1000 }, (_, i) =>
      material(`template-${i}`, { is_required: true }),
    );
    state.materials.push(material("new-sink", { product_url: "https://vendor.example/new", product_id: "sink", product: { id: "sink", name: "Sink" } }));
    expect((await db.listProcurement()).map((item) => item.material?.id)).toEqual(["new-sink"]);
  });

  it("requires the same product selection shown by the Spec Book", () => {
    expect(materialVisibleInProcurement({ is_required: true, quantity: 0 })).toBe(false);
    expect(
      materialVisibleInProcurement({ is_required: true, source_board_element_id: "layer" }),
    ).toBe(false);
    expect(materialVisibleInProcurement({ is_required: true, product_url: "  " })).toBe(false);
  });

  it("omits removed board selections, keeps current and manual ones, and preserves records", async () => {
    const product = { id: "product", name: "Lamp", price: "$80" };
    const source = { project_id: "project", source_board_id: "project", source_board_page_id: "page", source_board_element_id: "layer", product_id: product.id, product };
    state.materials = [material("removed", source), material("current", source), material("manual", { product_id: product.id, product })];
    const before = structuredClone(state.materials);
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ staleMaterialIds: ["removed"] }) });
    vi.stubGlobal("fetch", fetchMock);
    expect((await db.listProcurement()).map((item) => item.material?.id)).toEqual(["current", "manual"]);
    expect(fetchMock).toHaveBeenCalledWith("/api/spec-book-source-status?projectId=project", expect.objectContaining({ headers: { Authorization: "Bearer test-token" } }));
    expect(state.materials).toEqual(before);
    fetchMock.mockResolvedValue({ ok: true, json: async () => ({ staleMaterialIds: [] }) });
    expect((await db.listProcurement()).map((item) => item.material?.id)).toEqual(["removed", "current", "manual"]);
  });

  it("fails closed if current selections cannot be verified", async () => {
    state.materials = [material("selected", { product_id: "p", product: { id: "p" }, source_board_id: "project", source_board_page_id: "page", source_board_element_id: "layer" })];
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: false }));
    await expect(db.listProcurement()).rejects.toThrow("Could not check the current design selections");
  });

  it("hides an old Lovesy-style vanity and chair when the current board has replacements", async () => {
    const source = { source_board_id: "project", product_id: "p", product: { id: "p", name: "Vanity" } };
    state.materials = [
      material("old-vanity", { ...source, source_board_page_id: "old", source_board_element_id: "old-vanity-layer" }),
      material("old-chair", { ...source, source_board_page_id: "old", source_board_element_id: "old-chair-layer" }),
      material("current-vanity", { ...source, source_board_page_id: "current", source_board_element_id: "vanity-layer" }),
      material("current-chair", { ...source, source_board_page_id: "current", source_board_element_id: "chair-layer" }),
    ];
    const board = { pages: [{ id: "current", elements: [
      { id: "vanity-layer", materialItemId: "current-vanity" },
      { id: "chair-layer", materialItemId: "current-chair" },
    ] }] };
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: true, json: async () => ({ staleMaterialIds: staleSpecBookMaterialIds("project", state.materials, board) }) }));
    expect((await db.listProcurement()).map((item) => item.material?.id)).toEqual(["current-vanity", "current-chair"]);
  });
});


describe("invoice persistence uses current Procurement", () => {
  const invoice = (lines: any[], type = "product_invoice") => ({
    project_id: "project", raw_text: JSON.stringify({ type, draft: { lines } }),
  } as Parameters<typeof db.createFinancialInvoice>[0]);
  it("rejects a missing or reselected product before writing the invoice", async () => {
    state.materials = [material("linked", { product_id: "new", product: { id: "new" } })];
    await expect(db.createFinancialInvoice(invoice([{ sourceId: "linked", productId: "old", name: "Salvador" }]), [])).rejects.toThrow("Salvador");
    await expect(db.createFinancialInvoice(invoice([{ sourceId: "synthetic", productId: null, name: "Mayla" }]), [])).rejects.toThrow("Mayla");
    expect(state.invoiceWrites).toEqual([]);
  });
  it("allows the correctly linked product, fee-only and service invoices", async () => {
    state.materials = [material("linked", { product_id: "product", product: { id: "product" } })];
    await db.createFinancialInvoice(invoice([{ sourceId: "linked", productId: "product" }]), []);
    await db.createFinancialInvoice(invoice([]), []);
    await db.createFinancialInvoice(invoice([], "service_invoice"), []);
    expect(state.invoiceWrites).toHaveLength(3);
  });
});
