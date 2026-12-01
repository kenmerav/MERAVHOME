import { readFileSync } from "node:fs";
import { createContext, runInContext } from "node:vm";
import { describe, expect, it } from "vitest";

const extensionRoot = new URL("../chrome-extension/send-to-merav-studio/", import.meta.url);
const popupHtml = readFileSync(new URL("popup.html", extensionRoot), "utf8");
const scripts = ["quantity.js", "selection-review.js", "popup.js"].map((name) =>
  readFileSync(new URL(name, extensionRoot), "utf8"),
);

// Run the shipped popup scripts against browser/Chrome boundaries. No product is sent to Studio.
function popupHarness(options: { captureFails?: boolean; project?: Record<string, unknown>; blocked?: boolean; extraProjects?: Array<Record<string, unknown>>; productName?: string } = {}) {
  const elements = new Map<string, Element>();
  class Element {
    tagName: string;
    children: Element[] = [];
    listeners: Record<string, Array<(event: any) => unknown>> = {};
    hidden = false;
    disabled = false;
    open = false;
    checked = false;
    dataset: Record<string, string> = {};
    style: Record<string, string> = {};
    _id = "";
    _value = "";
    _text = "";
    classes = new Set<string>();
    classList = {
      add: (name: string) => this.classes.add(name),
      remove: (name: string) => this.classes.delete(name),
      toggle: (name: string, active: boolean) => active ? this.classes.add(name) : this.classes.delete(name),
    };
    constructor(tagName = "div") { this.tagName = tagName.toUpperCase(); }
    set id(value: string) { this._id = value; elements.set(value, this); }
    get id() { return this._id; }
    set value(value: unknown) { this._value = String(value); }
    get value() { return this._value; }
    set textContent(value: string) { this._text = value; this.children = []; if (this.tagName === "SELECT") this._value = ""; }
    get textContent() { return this._text; }
    get selectedOptions() { return this.children.filter((child) => child.value === this.value); }
    addEventListener(name: string, handler: (event: any) => unknown) { (this.listeners[name] ||= []).push(handler); }
    async dispatch(name: string) { for (const fn of this.listeners[name] || []) await fn({ target: this }); }
    appendChild(child: Element) { this.children.push(child); return child; }
    append(...children: Array<Element | string>) { this.children.push(...children.filter((child): child is Element => typeof child !== "string")); }
    add(child: Element) { this.appendChild(child); if (this.children.length === 1) this._value = child.value; }
    focus() {}
    setCustomValidity() {}
    reportValidity() {}
    hasAttribute(name: string) { return name === "data-preview-enabled"; }
  }
  class Select extends Element {
    constructor() { super("select"); }
    set value(value: unknown) { this._value = this.children.some((child) => child.value === String(value)) ? String(value) : ""; }
    get value() { return this._value; }
  }
  class Option extends Element {
    constructor(label: string, value: string) { super("option"); this.textContent = label; this.value = value; }
  }
  for (const match of popupHtml.matchAll(/<([a-z][\w-]*)\b([^>]*\bid="([^"]+)"[^>]*)>/gi)) {
    const element = match[1] === "select" ? new Select() : new Element(match[1]);
    element.id = match[3];
    element.hidden = /\bhidden\b/.test(match[2]);
    element.open = /\bopen\b/.test(match[2]);
  }
  for (const match of popupHtml.matchAll(/<select[^>]*id="([^"]+)"[^>]*>([\s\S]*?)<\/select>/g)) {
    for (const option of match[2].matchAll(/<option value="([^"]*)"[^>]*>(.*?)<\/option>/g))
      elements.get(match[1])!.add(new Option(option[2], option[1]));
  }
  const documentEvents: Record<string, () => Promise<unknown>> = {};
  const document = {
    getElementById: (id: string) => elements.get(id),
    createElement: (tag: string) => tag === "select" ? new Select() : new Element(tag),
    addEventListener: (name: string, handler: () => Promise<unknown>) => { documentEvents[name] = handler; },
    querySelectorAll: (selector: string) => selector === "button"
      ? [...elements.values()].filter((element) => element.tagName === "BUTTON") : [],
  };
  const capture = {
    tabId: 10,
    pageUrl: "https://vendor.example/sink",
    extraction: {
      sourcePageUrl: "https://vendor.example/sink",
      imageUrl: "https://vendor.example/sink.jpg",
      product: { name: options.productName || "Kitchen Sink", colorFinish: "Stainless steel", dimensions: "30 in", price: "499" },
    },
  };
  const settings: Record<string, any> = {
    extensionToken: "test-token", projectId: "project-1",
    roomByProject: { "project-1": "kitchen" }, itemByRoom: { kitchen: "sink" },
  };
  const roomData = (roomId = "kitchen") => ({
    selectionReviewVersion: 1,
    workflowMode: "design_board",
    selectedRoomId: roomId,
    rooms: [{ id: "kitchen", name: "Kitchen" }, { id: "bath", name: "Bathroom" }],
    openUrl: "/projects/project-1/design-boards",
    items: [
      { id: "sink", label: "Sink", revision: `${roomId}-sink-v1`, filled: false, quantity: roomId === "bath" ? 2 : 1,
        installationLocation: `${roomId} sink location`,
        ...(options.blocked ? { blockedReason: "Two existing sinks need a destination choice." } : {}) },
      { id: "faucet", label: "Faucet", revision: `${roomId}-faucet-v1`, filled: false, quantity: 1 },
      { id: "flooring", label: "Flooring", revision: `${roomId}-floor-v1`, filled: false, quantity: null },
      { id: "shower-floor-tile", label: "Shower floor tile", revision: `${roomId}-tile-v1`, filled: false, quantity: null },
    ],
  });
  const messages: any[] = [];
  const state = { captureFails: Boolean(options.captureFails), tab: { id: 10, url: capture.pageUrl },
    roomRequest: null as null | ((url: URL) => Promise<any>), saveResponse: null as null | Record<string, unknown>,
    storageSet: null as null | ((values: Record<string, any>) => Promise<void>),
    addItemRequest: null as null | (() => Promise<any>) };
  const chrome = {
    storage: {
      sync: { get: async () => structuredClone(settings), set: async (values: object) => {
        await state.storageSet?.(values);
        Object.assign(settings, values);
      } },
      local: { get: async () => ({}), set: async () => {} },
    },
    tabs: { query: async () => [state.tab], create: async () => {} },
    runtime: {
      onMessage: { addListener() {} }, openOptionsPage() {},
      sendMessage: async (message: any) => {
        messages.push(message);
        if (message.type === "MERAV_CAPTURE_PRODUCT") return state.captureFails
          ? { ok: false, error: "Could not find a product image." } : { ok: true, capture: structuredClone(capture) };
        if (message.type === "MERAV_GET_PRICE_QUEUE") return { ok: true, queue: null };
        if (message.type === "MERAV_SEND_CURRENT_TAB") return state.saveResponse || {
          ok: true, reviewed: false, destination: message.destination, roomId: message.roomId,
          requiredItemKey: message.requiredItemKey, nextItemId: "faucet", boardPageTitle: "Kitchen",
        };
      },
    },
  };
  const fetch = async (input: string, init?: { method?: string; body?: string }) => {
    const url = new URL(input);
    let body: unknown;
    if (url.pathname.endsWith("/projects")) body = {
      projects: [{ id: "project-1", name: "Merav Project", roomSelections: true, ...options.project },
        ...(options.extraProjects || [])],
    };
    else if (url.pathname.endsWith("/board-pages")) body = { pages: [{ id: "board-1", title: "Kitchen" }], selectedPageId: "board-1" };
    else if (init?.method === "POST") body = state.addItemRequest ? await state.addItemRequest() : {
      transient: true, added: true, workflowMode: "design_board",
      item: { id: "custom-prep-sink", label: "Prep sink", revision: "custom-v1", quantity: 1, filled: false },
    };
    else body = state.roomRequest ? await state.roomRequest(url) : roomData(url.searchParams.get("roomId") || "kitchen");
    return { ok: true, json: async () => body };
  };
  const context = createContext({ document, chrome, fetch, URL, URLSearchParams, Option,
    HTMLSelectElement: Select, setTimeout: () => 0,
    window: { location: { protocol: "chrome-extension:", search: "" }, setTimeout: () => 0 },
  });
  for (const script of scripts) runInContext(script, context);
  const el = (id: string) => elements.get(id)!;
  return { initialize: documentEvents.DOMContentLoaded, el, messages, settings, state, roomData,
    async change(id: string, value: string) { el(id).value = value; await el(id).dispatch("change"); },
    click: (id: string) => el(id).dispatch("click"),
  };
}

describe("extension product popup", () => {
  it("captures on open and sends the selected kitchen sink with one explicit click", async () => {
    const popup = popupHarness();
    await popup.initialize();
    expect(popup.messages.filter((message) => message.type === "MERAV_CAPTURE_PRODUCT")).toHaveLength(1);
    expect(popup.messages.some((message) => message.type === "MERAV_SEND_CURRENT_TAB")).toBe(false);
    expect(popup.el("previewName").textContent).toBe("Kitchen Sink");
    expect(popup.el("previewVariant").textContent).toBe("Stainless steel · 30 in");
    expect(popup.el("selectionDetails").open).toBe(false);
    expect(popup.el("advancedOptions").open).toBe(false);
    expect(popup.el("send").textContent).toBe("Save to Kitchen · Sink");
    expect(popup.el("send").disabled).toBe(false);
    await popup.click("send");
    expect(popup.messages.filter((message) => message.type === "MERAV_SEND_CURRENT_TAB")).toMatchObject([{
      projectId: "project-1", roomId: "kitchen", requiredItemKey: "sink", destination: "room_design",
      quantity: 1, itemRevision: "kitchen-sink-v1", review: { details: { confirmed: false } },
    }]);
  });

  it("reuses capture when choosing another item and keeps unknown quantity unverified", async () => {
    const popup = popupHarness();
    await popup.initialize();
    await popup.change("requiredItemSelect", "flooring");
    await popup.click("send");
    expect(popup.messages.filter((message) => message.type === "MERAV_CAPTURE_PRODUCT")).toHaveLength(1);
    expect(popup.messages.find((message) => message.type === "MERAV_SEND_CURRENT_TAB")).toMatchObject({
      requiredItemKey: "flooring", quantity: "TBD", review: { details: { confirmed: false } },
    });
  });

  it.each(["Porcelain Kitchen Sink", "Ceramic Kitchen Sink"])("keeps %s counted as a fixture", async (productName) => {
    const popup = popupHarness({ productName });
    await popup.initialize();
    expect(popup.el("quantityUnitInput").value).toBe("each");
    expect(popup.el("reviewSurface").value).toBe("");
    expect(popup.el("tileReview").hidden).toBe(true);
    await popup.click("send");
    expect(popup.messages.find((message) => message.type === "MERAV_SEND_CURRENT_TAB")).toMatchObject({
      review: { details: { quantityUnit: "each", surface: "" } },
    });
  });

  it("keeps porcelain shower-floor tile in square feet with unknown quantity", async () => {
    const popup = popupHarness({ productName: "Porcelain Mosaic" });
    await popup.initialize();
    await popup.change("requiredItemSelect", "shower-floor-tile");
    expect(popup.el("quantityUnitInput").value).toBe("sq ft");
    expect(popup.el("quantityInput").value).toBe("TBD");
    expect(popup.el("reviewSurface").value).toBe("Tile");
    expect(popup.el("tileReview").hidden).toBe(false);
  });

  it("prevents repeat-save clicks from filing the same sink into the next item", async () => {
    const popup = popupHarness();
    await popup.initialize();
    await popup.click("send");
    expect(popup.el("requiredItemSelect").value).toBe("sink");
    expect(popup.el("send").textContent).toBe("Saved to Kitchen · Sink");
    expect(popup.el("send").disabled).toBe(true);
    await popup.click("send");
    expect(popup.messages.filter((message) => message.type === "MERAV_SEND_CURRENT_TAB")).toHaveLength(1);
    await popup.click("saveAnother");
    expect(popup.el("requiredItemSelect").value).toBe("");
    expect(popup.el("send").disabled).toBe(true);
    await popup.change("requiredItemSelect", "faucet");
    expect(popup.el("send").disabled).toBe(false);
  });

  it("does not save failed captures and retries without automatically importing", async () => {
    const popup = popupHarness({ captureFails: true });
    await popup.initialize();
    expect(popup.el("send").disabled).toBe(true);
    expect(popup.el("reviewCaptureWarning").textContent).toContain("product image");
    popup.state.captureFails = false;
    await popup.click("rereadProduct");
    expect(popup.el("send").disabled).toBe(false);
    expect(popup.messages.some((message) => message.type === "MERAV_SEND_CURRENT_TAB")).toBe(false);
  });

  it("rejects capture from a tab that changed before the read completed", async () => {
    const popup = popupHarness();
    popup.state.tab.url = "https://vendor.example/different-product";
    await popup.initialize();
    expect(popup.el("send").disabled).toBe(true);
    expect(popup.el("reviewCaptureWarning").textContent).toContain("page changed");
  });

  it("ignores a stale room response when the user chooses another room", async () => {
    const popup = popupHarness();
    await popup.initialize();
    let resolveBath!: (value: unknown) => void;
    popup.state.roomRequest = async (url) => url.searchParams.get("roomId") === "bath"
      ? new Promise((resolve) => { resolveBath = resolve; }) : popup.roomData("kitchen");
    const bathChange = popup.change("roomSelect", "bath");
    for (let attempt = 0; attempt < 20 && !resolveBath; attempt += 1) await Promise.resolve();
    expect(resolveBath).toBeTypeOf("function");
    await popup.change("roomSelect", "kitchen");
    resolveBath(popup.roomData("bath"));
    await bathChange;
    expect(popup.el("roomSelect").value).toBe("kitchen");
    expect(popup.el("send").textContent).toBe("Save to Kitchen · Sink");
  });

  it("keeps ambiguous existing items blocked instead of enabling a replacement", async () => {
    const popup = popupHarness({ blocked: true });
    await popup.initialize();
    expect(popup.el("itemBlockedNotice").textContent).toContain("Two existing sinks");
    expect(popup.el("send").disabled).toBe(true);
    await popup.click("send");
    expect(popup.messages.some((message) => message.type === "MERAV_SEND_CURRENT_TAB")).toBe(false);
  });

  it.each(["choice", "loaded response"])("keeps the latest room when a %s preference write is delayed", async (phase) => {
    const popup = popupHarness();
    await popup.initialize();
    let release!: () => void;
    popup.state.storageSet = async (values) => {
      if (!release && values.roomByProject?.["project-1"] === "bath" &&
          (phase === "choice" || values.itemByRoom))
        await new Promise<void>((resolve) => { release = resolve; });
    };
    const bathChange = popup.change("roomSelect", "bath");
    for (let attempt = 0; attempt < 60 && !release; attempt += 1) await Promise.resolve();
    expect(release).toBeTypeOf("function");
    expect(popup.el("send").disabled).toBe(true);
    const kitchenChange = popup.change("roomSelect", "kitchen");
    expect(popup.el("roomSelect").value).toBe("kitchen");
    expect(popup.el("send").disabled).toBe(true);
    release();
    await Promise.all([bathChange, kitchenChange]);
    expect(popup.el("roomSelect").value).toBe("kitchen");
    expect(popup.el("send").textContent).toBe("Save to Kitchen · Sink");
    expect(popup.settings.roomByProject["project-1"]).toBe("kitchen");
  });

  it("uses the new room's quantity and installation defaults only after they are ready", async () => {
    const popup = popupHarness();
    await popup.initialize();
    let release!: () => void;
    popup.state.storageSet = async (values) => {
      if (!release && values.roomByProject?.["project-1"] === "bath" && values.itemByRoom)
        await new Promise<void>((resolve) => { release = resolve; });
    };
    const change = popup.change("roomSelect", "bath");
    for (let attempt = 0; attempt < 60 && !release; attempt += 1) await Promise.resolve();
    expect(release).toBeTypeOf("function");
    expect(popup.el("send").disabled).toBe(true);
    await popup.click("send");
    expect(popup.messages.some((message) => message.type === "MERAV_SEND_CURRENT_TAB")).toBe(false);
    release();
    await change;
    expect(popup.el("send").disabled).toBe(false);
    await popup.click("send");
    expect(popup.messages.find((message) => message.type === "MERAV_SEND_CURRENT_TAB")).toMatchObject({
      roomId: "bath", quantity: 2,
      review: { details: { installationLocation: "bath sink location" } },
    });
  });

  it("does not let a delayed project preference change the latest project's destination mode", async () => {
    const popup = popupHarness({ extraProjects: [{ id: "legacy", name: "Legacy Project", roomSelections: false }] });
    await popup.initialize();
    let release!: () => void;
    popup.state.storageSet = async (values) => {
      if (!release && values.projectId === "legacy")
        await new Promise<void>((resolve) => { release = resolve; });
    };
    const legacyChange = popup.change("projectSelect", "legacy");
    for (let attempt = 0; attempt < 20 && !release; attempt += 1) await Promise.resolve();
    expect(release).toBeTypeOf("function");
    const latestChange = popup.change("projectSelect", "project-1");
    release();
    await Promise.all([legacyChange, latestChange]);
    expect(popup.el("projectSelect").value).toBe("project-1");
    expect(popup.el("destinationSelect").value).toBe("room_design");
    expect(popup.el("send").textContent).toBe("Save to Kitchen · Sink");
    expect(popup.settings.projectId).toBe("project-1");
  });

  it("preserves direct-board compatibility on a server without room-selection support", async () => {
    const popup = popupHarness({ project: { roomSelections: undefined, roomDesignV2: false } });
    await popup.initialize();
    expect(popup.el("roomDesignFields").hidden).toBe(true);
    expect(popup.el("boardFields").hidden).toBe(false);
    expect(popup.el("send").textContent).toBe("Save to board");
    await popup.click("send");
    expect(popup.messages.find((message) => message.type === "MERAV_SEND_CURRENT_TAB")).toMatchObject({
      destination: "design_board", boardPageId: "board-1",
    });
  });

  it("selects a transient custom item without reloading it out of the legacy room", async () => {
    const popup = popupHarness();
    await popup.initialize();
    popup.el("newProductTypeInput").value = "Prep sink";
    await popup.click("saveProductType");
    expect(popup.el("requiredItemSelect").value).toBe("custom-prep-sink");
    expect(popup.el("send").disabled).toBe(false);
    expect(popup.messages.some((message) => message.type === "MERAV_SEND_CURRENT_TAB")).toBe(false);
    await popup.click("send");
    expect(popup.messages.find((message) => message.type === "MERAV_SEND_CURRENT_TAB")).toMatchObject({
      roomId: "kitchen", requiredItemKey: "custom-prep-sink", itemRevision: "custom-v1",
    });
  });

  it("does not return to an old room when an Add Item response arrives late", async () => {
    const popup = popupHarness();
    await popup.initialize();
    let release!: (value: unknown) => void;
    popup.state.addItemRequest = () => new Promise((resolve) => { release = resolve; });
    popup.el("newProductTypeInput").value = "Prep sink";
    const adding = popup.click("saveProductType");
    for (let attempt = 0; attempt < 20 && !release; attempt += 1) await Promise.resolve();
    expect(release).toBeTypeOf("function");
    await popup.change("roomSelect", "bath");
    release({ transient: true, added: true,
      item: { id: "custom-prep-sink", label: "Prep sink", revision: "custom-v1", filled: false } });
    await adding;
    expect(popup.el("roomSelect").value).toBe("bath");
    expect(popup.el("requiredItemSelect").value).toBe("sink");
    expect(popup.el("send").textContent).toBe("Save to Bathroom · Sink");
  });
});
