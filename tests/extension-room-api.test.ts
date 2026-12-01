import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

type Row = Record<string, any>;
const mock = vi.hoisted(() => ({ query: vi.fn(), rpc: vi.fn(), upload: vi.fn() }));
vi.mock("@tanstack/react-router", () => ({ createFileRoute: () => (options: unknown) => ({ options }) }));
vi.mock("@imgly/background-removal", () => ({ removeBackground: async () => new Blob(["test-image"], { type: "image/png" }) }));
vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: {
  rpc: mock.rpc,
  storage: {
    getBucket: async () => ({ data: { id: "test" } }), updateBucket: async () => ({ error: null }),
    from: () => ({ upload: mock.upload, getPublicUrl: (path: string) => ({ data: { publicUrl: `https://images.example/${path}` } }) }),
  },
  from: (table: string) => {
    const state: Row = { table, operation: "select", filters: [], single: false };
    const chain: Row = {};
    for (const method of ["select", "eq", "order", "limit", "maybeSingle", "single", "insert", "update"]) {
      chain[method] = (...args: unknown[]) => {
        if (method === "eq") state.filters.push(args);
        if (method === "single" || method === "maybeSingle") state.single = true;
        if (method === "insert" || method === "update") { state.operation = method; state.patch = args[0]; }
        return chain;
      };
    }
    chain.then = (resolve: (value: unknown) => unknown, reject: (reason: unknown) => unknown) =>
      Promise.resolve(mock.query(state)).then(resolve, reject);
    return chain;
  },
} }));

import { Route as ProjectsRoute } from "@/routes/api/extension/projects";
import { Route as RoomsRoute } from "@/routes/api/extension/room-design";
import { Route as ImportRoute } from "@/routes/api/extension/import-product";

type Handler = (context: { request: Request }) => Promise<Response>;
const handlers = (route: unknown) => (route as { options: { server: { handlers: Record<string, Handler> } } }).options.server.handlers;
let rows: Record<string, Row[]>;
let writes: Row[];
function request(method: string, path: string, body?: Row) {
  return new Request(`https://studio.example/api/extension/${path}`, { method,
    headers: { Authorization: "Bearer test-extension", "Content-Type": "application/json" },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
}
const importPayload = (revision: string) => ({
  projectId: "project", roomId: "kitchen", roomName: "Kitchen", requiredItemKey: "sink",
  destination: "room_design", itemRevision: revision, quantity: 1,
  sourcePageUrl: "https://retailer.example/K7570", imageDataUrl: "data:image/png;base64,dGVzdA==",
  product: { name: "K7570", vendor: "Kohler", colorFinish: "White", dimensions: "30 in", sku: "K7570", price: "$895" },
  review: { quantityUnit: "each", confirmed: false, purchase: { unitPrice: "$895", priceUnit: "each", priceType: "Retail", sellingUnit: "each" } },
});
async function roomItems() {
  const response = await handlers(RoomsRoute).GET({ request: request("GET", "room-design?projectId=project&roomId=kitchen") });
  return { response, data: await response.json() };
}
beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv("MERAV_EXTENSION_TOKEN", "test-extension");
  rows = {
    projects: [{ id: "project", name: "Existing Project", status: "Active" }],
    rooms: [{ id: "kitchen", name: "Kitchen", project_id: "project", sort_order: 0 }],
    room_design_projects: [], studio_feature_flags: [{ key: "room_design_v2", enabled: true }],
    room_design_workflows: [], products: [],
    design_boards: [{ project_id: "project", updated_at: "initial", board_state: {
      selectedPageId: "kitchen-page", pages: [{ id: "kitchen-page", title: "Kitchen", roomId: "kitchen", elements: [] }],
    } }],
  };
  writes = [];
  mock.upload.mockResolvedValue({ error: null });
  mock.query.mockImplementation((query: Row) => {
    const table = rows[query.table] || [];
    const matches = table.filter((row) => query.filters.every(([key, value]: [string, unknown]) => row[key] === value));
    if (query.operation === "insert") {
      const row = { id: `${query.table}-id`, ...query.patch };
      rows[query.table] = [...table, row];
      writes.push({ table: query.table, operation: query.operation, patch: query.patch });
      return { data: query.single ? row : [row], error: null };
    }
    if (query.operation === "update") {
      for (const row of matches) Object.assign(row, query.patch, { updated_at: "updated" });
      writes.push({ table: query.table, operation: query.operation, patch: query.patch });
      return { data: query.single ? matches[0] ?? null : matches, error: null };
    }
    return { data: query.single ? matches[0] ?? null : matches, error: null };
  });
  mock.rpc.mockResolvedValue({ error: null });
});
afterEach(() => vi.unstubAllEnvs());

describe("extension room destination API", () => {
  it("advertises legacy room selection without pretending it is a Room Design pilot", async () => {
    const response = await handlers(ProjectsRoute).GET({ request: request("GET", "projects") });
    expect(await response.json()).toMatchObject({ projects: [{ id: "project", roomSelections: true, roomDesignV2: false }] });
  });

  it("saves Kitchen → Sink to an existing project's board without enrollment, workflow or Materials writes", async () => {
    const { response, data } = await roomItems();
    expect(response.status).toBe(200);
    expect(data.workflowMode).toBe("design_board");
    const item = data.items.find((candidate: Row) => candidate.id === "sink");
    const saved = await handlers(ImportRoute).POST({ request: request("POST", "import-product", importPayload(item.revision)) });
    expect(saved.status).toBe(200);
    expect(await saved.json()).toMatchObject({ workflowMode: "design_board", roomId: "kitchen", requiredItemLabel: "Sink" });
    expect([...new Set(writes.map((write) => write.table))]).toEqual(["products", "design_boards"]);
    expect(mock.rpc).not.toHaveBeenCalled();
    expect(rows.products[0].category).toBe("Plumbing");
    expect(rows.design_boards[0].board_state.pages[0].elements[0]).toMatchObject({
      label: "Sink", materialRoomId: "kitchen", materialCategory: "Plumbing", materialQuantity: 1,
    });
    expect(rows.room_design_projects).toEqual([]);
    expect(rows.room_design_workflows).toEqual([]);
  });

  it("returns a custom legacy item without writing a placeholder or a workflow", async () => {
    const response = await handlers(RoomsRoute).POST({ request: request("POST", "room-design", {
      projectId: "project", roomId: "kitchen", roomName: "Kitchen", productTypeLabel: "Prep sink",
    }) });
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ transient: true, workflowMode: "design_board", item: { label: "Prep sink", filled: false } });
    expect(writes).toEqual([]);
  });

  it("keeps an enrolled project's room and board save atomic", async () => {
    rows.room_design_projects = [{ project_id: "project" }];
    const { data } = await roomItems();
    expect(data.workflowMode).toBe("room_design");
    const item = data.items.find((candidate: Row) => candidate.id === "sink");
    const response = await handlers(ImportRoute).POST({ request: request("POST", "import-product", importPayload(item.revision)) });
    expect(response.status).toBe(200);
    expect(mock.rpc).toHaveBeenCalledWith("save_extension_room_and_board", expect.objectContaining({
      p_project_id: "project", p_room_id: "kitchen",
      p_room_state: expect.objectContaining({ selections: [expect.objectContaining({ category: "Sink" })] }),
      p_board_state: expect.objectContaining({ pages: [expect.objectContaining({ elements: [expect.objectContaining({ label: "Sink" })] })] }),
    }));
    expect(writes.map((write) => write.table)).toEqual(["products"]);
  });

  it("does not route a disabled pilot through the legacy write path", async () => {
    rows.room_design_projects = [{ project_id: "project" }];
    rows.studio_feature_flags[0].enabled = false;
    const { response } = await roomItems();
    expect(response.status).toBe(403);
    const saved = await handlers(ImportRoute).POST({ request: request("POST", "import-product", importPayload("0".repeat(64))) });
    expect(saved.status).toBe(403);
    expect(writes).toEqual([]);
    expect(mock.rpc).not.toHaveBeenCalled();
    expect(mock.upload).not.toHaveBeenCalled();
  });

  it("rejects a changed legacy item before storing an image or product", async () => {
    const { data } = await roomItems();
    const item = data.items.find((candidate: Row) => candidate.id === "sink");
    rows.design_boards[0].board_state.pages[0].elements.push({
      id: "another-selection", type: "image", label: "Sink", productName: "Someone else's selection",
      materialRoomId: "kitchen", x: 0, y: 0, width: 100, height: 100, zIndex: 1,
    });
    const response = await handlers(ImportRoute).POST({ request: request("POST", "import-product", importPayload(item.revision)) });
    expect(response.status).toBe(409);
    expect(writes).toEqual([]);
    expect(mock.upload).not.toHaveBeenCalled();
  });
});
