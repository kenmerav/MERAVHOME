import { afterEach, beforeEach, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  create: vi.fn(), success: vi.fn(), error: vi.fn(), estimate: false,
}));
vi.mock("react", async (load) => ({
  ...await load<any>(),
  useState: (initial: any) => [typeof initial === "function" ? initial() : initial === "invoice" && mocks.estimate ? "estimate" : initial, vi.fn()],
  useMemo: (fn: any) => fn(), useEffect: () => {}, useRef: (initial: any) => ({ current: initial }),
}));
vi.mock("@/lib/db", () => ({ db: { createFinancialInvoice: mocks.create } }));
vi.mock("sonner", () => ({ toast: { success: mocks.success, error: mocks.error } }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));
import { applyInvoicePaymentLink } from "@/lib/invoiceDocuments";
import { ProductInvoiceCreator } from "@/components/ProductInvoiceCreator";

let printWindow: any;
let openWindow: ReturnType<typeof vi.fn>;
beforeEach(() => {
  vi.clearAllMocks();
  mocks.estimate = false;
  mocks.create.mockResolvedValue({ id: "saved-invoice" });
  printWindow = {
    closed: false, opener: {}, close: vi.fn(), focus: vi.fn(), print: vi.fn(),
    document: { body: { textContent: "" }, open: vi.fn(), write: vi.fn(), close: vi.fn(), title: "", images: [] },
    setTimeout: vi.fn(),
  };
  openWindow = vi.fn(() => printWindow);
  vi.stubGlobal("window", { open: openWindow });
});
afterEach(() => vi.unstubAllGlobals());

function findButton(node: any, label: string): any {
  if (!node || typeof node !== "object") return;
  if (Array.isArray(node)) return node.map((child) => findButton(child, label)).find(Boolean);
  const children = node.props?.children;
  if (node.type === "button" && JSON.stringify(children).includes(label)) return node;
  return findButton(children, label);
}
function editor(sourceDraft?: unknown) {
  const onSaved = vi.fn();
  const tree = ProductInvoiceCreator({
    projectId: "project-a", projectName: "Bella Vista", clientName: "Kip", defaultTaxRate: "8", sourceDraft,
    items: [{ id: "material-a", material: {
      client_product_name: "Bathroom sink", category: "Plumbing", quantity: 2, quantity_unit: "count",
      image_url: null, color: "White", product_url: "https://vendor.example/sink?finish=white&size=m", cad_label: null, notes: null,
    }, room_product: { product: {
      id: "product-a", name: "Sink", category: "Plumbing", price: "250", unit_cost: "150",
      shipping: "10", image_url: null, vendor: "Vendor", finish: "White", dimensions: null,
      sku: null, product_url: null,
    }, room: { id: "room-a", name: "Bathroom" } } }], onSaved,
  });
  return { onSaved, tree, download: findButton(tree, "Save & Download / Print PDF")?.props.onClick,
    save: findButton(tree, "Save Invoice")?.props.onClick };
}

it("saves the exact preview and payment totals before opening the printable invoice", async () => {
  let finish: any;
  mocks.create.mockImplementation(() => new Promise((resolve) => { finish = resolve; }));
  const form = editor();
  const pending = form.download();
  expect(openWindow).toHaveBeenCalledWith("", "_blank");
  expect(printWindow.document.write).not.toHaveBeenCalled();
  expect(form.onSaved).not.toHaveBeenCalled();
  finish({ id: "saved-invoice" });
  await pending;
  const [invoice, payments] = mocks.create.mock.calls[0];
  expect(invoice).toMatchObject({ project_id: "project-a", total_amount: 550, balance_due: 550 });
  expect(payments[0]).toMatchObject({ project_id: "project-a", amount: 550 });
  const printedHtml = printWindow.document.write.mock.calls[0][0];
  expect(printedHtml).toBe(decodeURIComponent(invoice.pdf_data_url.split(",")[1]));
  expect(printedHtml).toContain("Bathroom sink");
  expect(printedHtml).toContain("<span>Shipping:</span><span>$10.00</span>");
  expect(form.onSaved).toHaveBeenCalledTimes(1);
  expect(form.onSaved).toHaveBeenCalledWith("saved-invoice");
  printWindow.setTimeout.mock.calls[0][0]();
  expect(printWindow.print).toHaveBeenCalledOnce();
});
it("ignores repeated download and Save clicks while the same invoice is saving", async () => {
  let finish: any;
  mocks.create.mockImplementation(() => new Promise((resolve) => { finish = resolve; }));
  const form = editor();
  const first = form.download();
  await form.download(); await form.save();
  expect(mocks.create).toHaveBeenCalledTimes(1);
  expect(openWindow).toHaveBeenCalledTimes(1);
  finish({ id: "saved-invoice" }); await first;
});
it.each(["rejected", "missing"])("keeps the draft and prevents printing when persistence is %s", async (failure) => {
  if (failure === "rejected") mocks.create.mockRejectedValue(new Error("Save failed"));
  else mocks.create.mockResolvedValue(null);
  const form = editor(); await form.download();
  expect(printWindow.close).toHaveBeenCalledOnce();
  expect(printWindow.document.write).not.toHaveBeenCalled();
  expect(form.onSaved).not.toHaveBeenCalled();
  expect(mocks.success).not.toHaveBeenCalled();
  expect(mocks.error).toHaveBeenCalledOnce();
  mocks.create.mockResolvedValue({ id: "retry-saved" });
  await form.save();
  expect(form.onSaved).toHaveBeenCalledOnce();
});
it("does not create an invoice when a popup is blocked", async () => {
  openWindow.mockReturnValue(null);
  const form = editor(); await form.download();
  expect(mocks.create).not.toHaveBeenCalled();
  expect(mocks.error.mock.calls[0][0]).toContain("Allow popups");
});
it("keeps a successfully saved invoice when the print window is closed", async () => {
  printWindow.closed = true;
  const form = editor(); await form.download();
  expect(mocks.create).toHaveBeenCalledOnce();
  expect(form.onSaved).toHaveBeenCalledOnce();
  expect(mocks.error.mock.calls[0][0]).toContain("Invoice saved");
});
it("still supports Save Invoice without a download window", async () => {
  const form = editor(); await form.save();
  expect(mocks.create).toHaveBeenCalledOnce();
  expect(form.onSaved).toHaveBeenCalledOnce();
  expect(form.onSaved).toHaveBeenCalledWith("saved-invoice");
  expect(openWindow).not.toHaveBeenCalled();
});

it("carries named fees into the saved invoice, printable totals, and payment amount", async () => {
  const serviceFees = [
    { name: "Receiving & Installation", amount: "$1,250.50", taxable: false },
    { name: "Site Setup", amount: "100", taxable: true },
  ];
  const form = editor({ lines: [{ sourceId: "material-a" }], serviceFees });
  await form.download();
  const [invoice, payments] = mocks.create.mock.calls[0];
  const saved = JSON.parse(invoice.raw_text);
  expect(saved.draft.serviceFees).toMatchObject(serviceFees);
  expect(saved.totals).toMatchObject({ subtotal: 500, shipping: 10, tax: 48, total: 1908.50 });
  expect(invoice).toMatchObject({ total_amount: 1908.50, balance_due: 1908.50 });
  expect(payments[0].amount).toBe(1908.50);
  const html = printWindow.document.write.mock.calls[0][0];
  expect(html).toContain("<span>Receiving &amp; Installation</span><span>$1,250.50</span>");
  expect(html).toContain("<span>Site Setup</span><span>$100.00</span>");
  expect(html.match(/Shipping:/g)).toHaveLength(1);
  expect(html).toContain("$1,908.50");
});

it.each([
  { name: "", amount: "1200" },
  { name: "Receiving", amount: "-1200" },
  { name: "Installation", amount: "1,200.555" },
])("requires a name and valid dollar amount before saving fees", async (fee) => {
  const form = editor({ lines: [{ sourceId: "material-a" }], serviceFees: [fee] });
  await form.save();
  expect(mocks.create).not.toHaveBeenCalled();
  expect(mocks.error).toHaveBeenCalledWith(expect.stringContaining("service fee"));
});

it("saves and prints a product invoice without item subtitles when the option is off", async () => {
  const form = editor({
    showItemSubtitles: false,
    lines: [{ sourceId: "material-a", productId: "product-a", name: "Bathroom sink", room: "Bathroom", finish: "White" }],
  });
  await form.download();
  const [invoice] = mocks.create.mock.calls[0];
  expect(JSON.parse(invoice.raw_text).draft.showItemSubtitles).toBe(false);
  const html = printWindow.document.write.mock.calls[0][0];
  expect(html).toBe(decodeURIComponent(invoice.pdf_data_url.split(",")[1]));
  expect(html).toContain("<strong>Bathroom sink</strong>");
  expect(html).not.toContain('<div class="muted">Bathroom');
});


it("prints an estimate with the same client pricing but without saving or requesting payment", async () => {
  mocks.estimate = true;
  const form = editor({
    lines: [{ sourceId: "material-a" }],
    serviceFees: [{ name: "Receiving", amount: "100", taxable: false }],
    paid: "300",
    notes: "Legacy invoice payment instructions",
  });
  expect(form.save).toBeUndefined();
  expect(form.download).toBeUndefined();
  expect(findButton(form.tree, "Generate")).toBeUndefined();
  const button = findButton(form.tree, "Download / Print Estimate PDF");
  expect(button.props.disabled).toBe(false);
  await button.props.onClick();
  expect(mocks.create).not.toHaveBeenCalled();
  expect(form.onSaved).not.toHaveBeenCalled();
  expect(printWindow.print).toHaveBeenCalledOnce();
  expect(printWindow.document.title).toBe("Bella Vista - Product Estimate.pdf");
  const html = printWindow.document.write.mock.calls[0][0];
  expect(html).toContain("PRODUCT ESTIMATE");
  expect(html).toContain("Bathroom sink");
  expect(html).toContain("<span>Shipping:</span><span>$10.00</span>");
  expect(html).toContain("<span>Receiving</span><span>$100.00</span>");
  expect(html).toContain("<span>Tax:</span><span>$40.00</span>");
  expect(html).toContain("$650.00");
  expect(html).not.toMatch(/CLICK HERE TO PAY|Paid:|Balance:|Due:|Legacy invoice payment instructions|PRODUCT INVOICE|\$150\.00/);
});

it("keeps the estimate draft when the print window is blocked", async () => {
  mocks.estimate = true;
  openWindow.mockReturnValue(null);
  const form = editor();
  await findButton(form.tree, "Download / Print Estimate PDF").props.onClick();
  expect(mocks.create).not.toHaveBeenCalled();
  expect(form.onSaved).not.toHaveBeenCalled();
  expect(mocks.error).toHaveBeenCalledWith(expect.stringContaining("Allow popups"));
});


it.each([true, false])("preserves the invoice product-link selection (%s) in the saved and printable copy", async (showProductLinks) => {
  const form = editor({ lines: [{ sourceId: "material-a" }], showProductLinks });
  await form.download();
  const [invoice, payments] = mocks.create.mock.calls[0];
  expect(JSON.parse(invoice.raw_text).draft.showProductLinks).toBe(showProductLinks);
  expect(invoice).toMatchObject({ total_amount: 550, balance_due: 550 });
  expect(payments[0].amount).toBe(550);
  const html = printWindow.document.write.mock.calls[0][0];
  expect(html).toBe(decodeURIComponent(invoice.pdf_data_url.split(",")[1]));
  const reopened = applyInvoicePaymentLink(html, "https://buy.stripe.com/current");
  expect(reopened.includes('href="https://vendor.example/sink?finish=white&amp;size=m"')).toBe(showProductLinks);
  expect(reopened).toContain('href="https://buy.stripe.com/current"');
});

it("saves the edited subtitle in the invoice and uses it in the downloaded PDF", async () => {
  const form = editor({ lines: [{ sourceId: "material-a", subtitleOverride: "White porcelain & satin" }] });
  await form.download();
  const [invoice] = mocks.create.mock.calls[0];
  expect(JSON.parse(invoice.raw_text).draft.lines[0].subtitleOverride).toBe("White porcelain & satin");
  expect(printWindow.document.write.mock.calls[0][0]).toContain('<div class="muted">White porcelain &amp; satin</div>');
});

it("blocks saving and printing an invoice-only product without a real Procurement source", async () => {
  const form = editor({ lines: [{ sourceId: "moore-revision-salvador", name: "Salvador", quantity: "1", unitPrice: "1599", quantityUnit: "count", priceUnit: "unit", selected: true }] });
  await form.save();
  await form.download();
  expect(mocks.create).not.toHaveBeenCalled();
  expect(openWindow).not.toHaveBeenCalled();
  expect(mocks.error).toHaveBeenCalledWith(expect.stringContaining("Procurement"));
});
