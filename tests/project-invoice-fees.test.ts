import { describe, expect, it } from "vitest";
import { buildProductInvoiceHtml, makeProductInvoiceDraft, productInvoiceTotals } from "@/components/ProductInvoiceCreator";
import { validateProjectInvoiceFee, type ProjectInvoiceFee } from "@/lib/projectInvoiceFees";

const fee: ProjectInvoiceFee = {
  id: "de449d08-7f21-4c7d-8b96-cf8f4b6b7163",
  project_id: "project-a",
  name: "Receiving and installation",
  our_cost: 2562.50,
  client_price: 2900,
  taxable: false,
  active: true,
  revision: 1,
  created_at: "2026-12-04T19:30:00Z",
};
const draft = (projectFees: ProjectInvoiceFee[], sourceDraft?: unknown) =>
  makeProductInvoiceDraft({projectName:"Test project", clientName:"Client", items:[], defaultTaxRate:"8", onlyApproved:false, projectFees, sourceDraft});

describe("reusable project fees", () => {
  it("includes the active fee in independent drafts and excludes internal cost from rendered and stored invoice details", () => {
    const first = draft([fee]);
    const second = draft([fee]);
    expect(first.serviceFees).toEqual(second.serviceFees);
    expect(second.serviceFees[0]).toMatchObject({ name: fee.name, amount: "2900.00", projectFeeId: fee.id });
    const totals = productInvoiceTotals(second);
    expect(totals).toMatchObject({ subtotal: 0, shipping: 0, tax: 0, total: 2900 });
    const html = buildProductInvoiceHtml(second, totals);
    expect(html).toContain("<span>Receiving and installation</span><span>$2,900.00</span>");
    expect(html).not.toContain("2,562.50");
    expect(JSON.stringify({ draft: second, totals })).not.toContain("2562.5");
    first.serviceFees = [];
    expect(draft([fee]).serviceFees).toHaveLength(1);
  });

  it("refreshes changed defaults, carries one-time fees, and doesn't revive removed project fees or double a matching legacy fee", () => {
    const old = draft([fee]);
    old.serviceFees.push(
      { id: "legacy-duplicate", name: "  RECEIVING AND INSTALLATION ", amount: "2800", taxable: false },
      { id: "misc", name: "Site setup", amount: "100", taxable: false },
    );
    const copied = draft([{ ...fee, client_price: 3000, taxable: true }], old);
    expect(copied.serviceFees.map(({name, amount}) => [name, amount])).toEqual([[fee.name, "3000.00"], ["Site setup", "100"]]);
    expect(productInvoiceTotals(copied)).toMatchObject({ tax: 240, total: 3340 });
    expect(old.serviceFees[0].amount).toBe("2900.00");
    const linkedOnly = draft([fee]);
    expect(draft([{ ...fee, active: false }], linkedOnly).serviceFees).toEqual([]);
  });

  it("accepts zero internal cost but requires a positive client price and a name", () => {
    expect(validateProjectInvoiceFee(" Setup ", "0", "$1,000.50", true)).toEqual({ name:"Setup", our_cost:0, client_price:1000.50, taxable:true });
    expect(() => validateProjectInvoiceFee(" ", "0", "1", false)).toThrow(/fee name/i);
    expect(() => validateProjectInvoiceFee("Setup", "", "1", false)).toThrow(/our cost/i);
    expect(() => validateProjectInvoiceFee("Setup", "0", "0", false)).toThrow(/client price/i);
    expect(() => validateProjectInvoiceFee("Setup", "1.001", "1", false)).toThrow(/two decimal/i);
  });
});
