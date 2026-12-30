import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { formatMoney } from "@/lib/money";
import { EvidenceSource } from "@/components/ProfitabilityEvidence";
import { stripePaidReceipt } from "@/lib/stripePaidReceipts";
import { financialInvoiceLedger } from "@/lib/financialInvoiceLedger";
import type { FinancialInvoice } from "@/lib/db";
import {
  blankProfitability,
  calculateProjectProfitability,
  profitabilityInvoiceEvidence,
  DIRECT_COST_CATEGORIES,
  directCostNet,
  invoiceDate,
  parseInvoiceCost,
  suggestedInvoiceRevenue,
  validateDirectCost,
  type DirectCostCategory,
  type ProfitabilityInput,
} from "@/lib/projectProfitability";
import {
  getProfitability,
  saveProfitability,
  listProfitabilityInvoices,
} from "@/lib/projectProfitabilityDb";

const currency = (v: number | null) => (v === null ? "Incomplete" : formatMoney(v));
const today = () =>
  new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Phoenix",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
const field = "w-full border border-border bg-background px-3 py-2 text-sm";
export function ProjectProfitabilityPanel({ projectId }: { projectId: string }) {
  const qc = useQueryClient();
  const key = ["projectProfitability", projectId];
  const review = useQuery({ queryKey: key, queryFn: () => getProfitability(projectId) });
  const inv = useQuery({
    queryKey: ["financialInvoices", projectId, "profitability"],
    queryFn: () => listProfitabilityInvoices(projectId),
  });
  const [draft, setDraft] = useState<ProfitabilityInput | null>(null);
  const [revision, setRevision] = useState<number | null>(null);
  const [error, setError] = useState("");
  const [selectedId, setSelectedId] = useState("");
  const [disposition, setDisposition] = useState<"include" | "exclude">("include");
  const [revenue, setRevenue] = useState("");
  const [source, setSource] = useState("");
  const [editingCost, setEditingCost] = useState<string | null>(null);
  const invoiceList = inv.data ?? [];
  const value = draft ?? review.data ?? blankProfitability();
  const invoice = invoiceList.find((i) => i.id === selectedId);
  const summary = calculateProjectProfitability(invoiceList, value);
  const save = useMutation({
    mutationFn: () => saveProfitability(projectId, draft!, revision),
    onSuccess: (result) => {
      qc.setQueryData(key, result);
      void qc.invalidateQueries({ queryKey: ["projectProfitability", "all"] });
      setDraft(null);
      setError("");
    },
    onError: (e) => setError(e.message),
  });
  function editValue(patch: Partial<ProfitabilityInput>) {
    if (!draft) setRevision(review.data?.revision ?? null);
    setDraft({ ...value, ...patch });
    setError("");
  }
  function selectInvoice(i: FinancialInvoice) {
    const existing = value.invoice_reviews[i.id];
    setSelectedId(i.id);
    setDisposition(existing?.disposition ?? "include");
    const suggested = existing?.revenue ?? suggestedInvoiceRevenue(i);
    setRevenue(suggested === null ? "" : String(suggested));
    setSource(existing?.source ?? "");
  }
  function submitReview(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!invoice) return;
    try {
      if (!source.trim())
        throw new Error(
          "Document the sent invoice, signed agreement or verified receipt used to review this record.",
        );
      const ledger = financialInvoiceLedger(invoice);
      const amount = disposition === "include" ? parseInvoiceCost(revenue) : null;
      if (disposition === "include" && (amount === null || amount > ledger.adjustedTotal + 0.005))
        throw new Error(
          "Enter the verified pre-tax revenue, no more than the adjusted invoice total.",
        );
      editValue({
        invoice_reviews: {
          ...value.invoice_reviews,
          [invoice.id]: {
            disposition,
            revenue: amount,
            ledgerTotal: ledger.adjustedTotal,
            source: source.trim(),
          },
        },
      });
      setSelectedId("");
    } catch (e) {
      setError((e as Error).message);
    }
  }
  function submitCost(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const f = new FormData(event.currentTarget);
    try {
      const amount = parseInvoiceCost(String(f.get("amount") ?? ""));
      if (amount === null) throw new Error("Enter an actual cost, or 0 if verified.");
      const remaining = value.direct_costs.filter((c) => c.id !== editingCost);
      const item = validateDirectCost(
        {
          date: String(f.get("date") ?? ""),
          vendor: String(f.get("vendor") ?? ""),
          category: String(f.get("category")) as DirectCostCategory,
          amount,
          reference: String(f.get("reference") ?? ""),
        },
        remaining,
      );
      editValue({
        direct_costs: [...remaining, { ...item, id: editingCost ?? crypto.randomUUID() }],
        costs_reviewed_through: null,
      });
      event.currentTarget.reset();
      setEditingCost(null);
    } catch (e) {
      setError((e as Error).message);
    }
  }
  if (review.isPending || inv.isPending)
    return (
      <section className="border border-border p-5 mb-8 text-sm">
        Loading project profitability…
      </section>
    );
  if (review.isError || inv.isError)
    return (
      <section className="border border-border p-5 mb-8">
        <h2 className="font-display text-2xl">Project profitability</h2>
        <p role="alert" className="text-sm text-muted-foreground mt-2">
          Reconciliation is unavailable. No profit estimate is shown.{" "}
          <button
            className="underline"
            onClick={() => {
              void review.refetch();
              void inv.refetch();
            }}
          >
            Retry
          </button>
        </p>
      </section>
    );
  const cost = value.direct_costs.find((c) => c.id === editingCost);
  return (
    <section aria-label="Project profitability" className="border border-border p-5 sm:p-6 mb-10">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="eyebrow mb-1">Private financial review</div>
          <h2 className="font-display text-3xl">Project profitability</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Reconciled client revenue less direct project expenses, excluding sales tax and company
            overhead. Includes unpaid contracted amounts; not bank cash flow.
          </p>
        </div>
        {draft && (
          <div className="flex gap-2">
            <Button disabled={save.isPending} onClick={() => save.mutate()}>
              {save.isPending ? "Saving…" : "Save review"}
            </Button>
            <Button
              variant="outline"
              disabled={save.isPending}
              onClick={() => {
                setDraft(null);
                setError("");
                setSelectedId("");
                setEditingCost(null);
              }}
            >
              Discard
            </Button>
          </div>
        )}
      </div>
      <dl className="mt-5 grid gap-3 grid-cols-2 lg:grid-cols-7">
        {[
          [
            "Verified invoice revenue",
            summary.included ? formatMoney(summary.revenue) : "Not verified",
          ],
          ["Collected incl. tax", formatMoney(summary.paid)],
          ["Unpaid balance", formatMoney(summary.due)],
          [
            "Recorded direct costs",
            value.direct_costs.length ? formatMoney(summary.directCosts) : "Not documented",
          ],
          [
            "Revenue less recorded costs",
            summary.included ? formatMoney(summary.revenue - summary.directCosts) : "Not verified",
          ],
          ["Gross profit", currency(summary.grossProfit)],
          [
            "Gross margin",
            summary.margin === null ? "Incomplete" : summary.margin.toFixed(1) + "%",
          ],
        ].map(([label, val]) => (
          <div key={label} className="bg-bone/25 p-3 border border-border">
            <dt className="eyebrow">{label}</dt>
            <dd className="font-display text-2xl mt-1">{val}</dd>
          </div>
        ))}
      </dl>
      <p className="mt-3 text-xs text-muted-foreground">
        {summary.included} included · {summary.excluded} excluded · {summary.unreviewed} need
        invoice review
        {summary.overlap > 0 ? ` · ${summary.overlap} duplicate payment references` : ""}{" "}
        {summary.invalidCosts > 0 ? ` · ${summary.invalidCosts} invalid cost records` : ""} ·{" "}
        {summary.costsReviewed
          ? `Costs reconciled through ${summary.checkedThrough}`
          : "Direct-cost review incomplete"}
        .
      </p>
      {!summary.complete && (
        <p className="mt-3 border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
          Profit stays incomplete until invoice versions/receipts and direct costs are reviewed.
          Revenue less recorded costs is a provisional remainder, not final profit. Unreviewed
          amounts are not assumed to be zero.
        </p>
      )}
      <details className="mt-6 border-t border-border pt-4" open>
        <summary className="cursor-pointer font-medium text-sm">
          Invoice &amp; receipt sources · Review invoice records ({invoiceList.length})
        </summary>
        <p className="text-xs text-muted-foreground mt-2">
          Include the actual contract/invoice or standalone receipt once. Exclude previews,
          superseded or duplicated records; use original sent invoices and cleared receipts. The
          source note explains each decision.
        </p>
        <div className="overflow-x-auto mt-3">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-xs text-muted-foreground">
                <th className="p-2">Invoice / receipt</th>
                <th className="p-2">Date</th>
                <th className="p-2 text-right">Recorded total</th>
                <th className="p-2 text-right">Recorded paid</th>
                <th className="p-2 text-right">Balance</th>
                <th className="p-2 min-w-[240px]">Source / evidence</th>
                <th className="p-2">Review</th>
              </tr>
            </thead>
            <tbody>
              {profitabilityInvoiceEvidence(invoiceList, value).map(
                ({ invoice: i, ledger, review: checked, savedReview, status }) => {
                  const receipt = stripePaidReceipt(i);
                  const extraLinks = receipt
                    ? [
                        receipt.receiptUrl ??
                          "https://dashboard.stripe.com/payments/" + receipt.paymentIntentId,
                      ]
                    : [];
                  return (
                    <tr key={i.id} className="border-t border-border align-top">
                      <td className="p-2">
                        <div>{i.file_name ?? "Untitled invoice"}</div>
                        <div className="text-xs mt-1 text-muted-foreground">
                          {[
                            i.client_name,
                            i.provider_name,
                            receipt ? "Stripe receipt" : "Studio invoice",
                          ]
                            .filter(Boolean)
                            .join(" · ")}
                        </div>
                        <a
                          href={"#financial-invoice-" + i.id}
                          className="inline-block mt-1 text-xs underline"
                        >
                          Open invoice record ↗
                        </a>
                      </td>
                      <td className="p-2 whitespace-nowrap">{invoiceDate(i)}</td>
                      <td className="p-2 text-right whitespace-nowrap">
                        {formatMoney(ledger.adjustedTotal)}
                      </td>
                      <td className="p-2 text-right whitespace-nowrap">
                        {formatMoney(ledger.netPaid)}
                      </td>
                      <td className="p-2 text-right whitespace-nowrap">
                        {formatMoney(ledger.balanceDue)}
                      </td>
                      <td className="p-2">
                        <EvidenceSource
                          reference={savedReview?.source}
                          additionalLinks={extraLinks}
                        />
                        {savedReview && !checked && (
                          <p className="text-xs text-amber-900 mt-1">
                            Saved review no longer matches invoice.
                          </p>
                        )}
                      </td>
                      <td className="p-2">
                        <button className="underline text-xs" onClick={() => selectInvoice(i)}>
                          {status === "included"
                            ? "Included · " + formatMoney(checked!.revenue!)
                            : status === "excluded"
                              ? "Excluded"
                              : status === "duplicate-payment"
                                ? "Duplicate payment"
                                : "Review needed"}
                        </button>
                      </td>
                    </tr>
                  );
                },
              )}
            </tbody>
          </table>
        </div>
        {invoice && (
          <form className="mt-3 border border-border p-4" onSubmit={submitReview}>
            <p className="text-sm font-medium mb-3">{invoice.file_name}</p>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="text-xs">
                Treatment
                <select
                  className={field}
                  value={disposition}
                  onChange={(e) => setDisposition(e.target.value as "include" | "exclude")}
                >
                  <option value="include">Include current invoice / distinct receipt</option>
                  <option value="exclude">Exclude duplicate, superseded or unsent</option>
                </select>
              </label>
              {disposition === "include" && (
                <label className="text-xs">
                  Verified revenue before tax, net of adjustments
                  <Input
                    value={revenue}
                    inputMode="decimal"
                    onChange={(e) => setRevenue(e.target.value)}
                    placeholder="Enter verified amount"
                  />
                </label>
              )}
            </div>
            <label className="block text-xs mt-3">
              Source / why included or excluded
              <Input
                value={source}
                onChange={(e) => setSource(e.target.value)}
                placeholder="Sent invoice date, receipt ID, contract or source link"
              />
            </label>
            <div className="mt-3 flex gap-2">
              <Button size="sm" type="submit">
                Apply review
              </Button>
              <Button size="sm" type="button" variant="outline" onClick={() => setSelectedId("")}>
                Cancel
              </Button>
            </div>
          </form>
        )}
      </details>
      <div className="mt-6 border-t border-border pt-4">
        <h3 className="font-medium text-sm">Actual direct costs</h3>
        {Object.entries(summary.costBreakdown).some(([, amount]) => amount !== 0) && (
          <dl className="mt-2 flex flex-wrap gap-2">
            {Object.entries(summary.costBreakdown)
              .filter(([, amount]) => amount !== 0)
              .map(([category, amount]) => (
                <div key={category} className="border border-border px-3 py-2 text-xs">
                  <dt className="text-muted-foreground">{category}</dt>
                  <dd className="font-medium">{formatMoney(amount)}</dd>
                </div>
              ))}
          </dl>
        )}
        <p className="text-xs text-muted-foreground mt-1">
          Enter each vendor bill, receipt or confirmed project labor cost once. Include freight,
          storage and installation; use vendor credit for refunds. Don't add invoice estimates
          separately to the same actual expenses.
        </p>
        <div className="overflow-x-auto mt-3">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-xs text-muted-foreground">
                <th className="p-2">Date</th>
                <th className="p-2">Vendor / category</th>
                <th className="p-2">Source reference</th>
                <th className="p-2 text-right">Actual cost</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {[...value.direct_costs]
                .sort(
                  (a, b) =>
                    a.category.localeCompare(b.category) ||
                    b.date.localeCompare(a.date) ||
                    a.vendor.localeCompare(b.vendor),
                )
                .map((c) => (
                  <tr key={c.id} className="border-t border-border">
                    <td className="p-2 whitespace-nowrap">{c.date}</td>
                    <td className="p-2">
                      {c.vendor}
                      <div className="text-xs text-muted-foreground">{c.category}</div>
                    </td>
                    <td className="p-2">
                      <EvidenceSource reference={c.reference} />
                      <div className="text-xs text-muted-foreground break-all mt-1">
                        Ref: {c.id}
                      </div>
                    </td>
                    <td className="p-2 text-right">{formatMoney(directCostNet(c))}</td>
                    <td className="text-right p-2">
                      <button className="text-xs underline" onClick={() => setEditingCost(c.id)}>
                        Edit
                      </button>
                      {" · "}
                      <button
                        className="text-xs underline"
                        onClick={() => {
                          editValue({
                            direct_costs: value.direct_costs.filter((d) => d.id !== c.id),
                            costs_reviewed_through: null,
                          });
                          setEditingCost(null);
                        }}
                      >
                        Remove from review
                      </button>
                    </td>
                  </tr>
                ))}
              {!value.direct_costs.length && (
                <tr>
                  <td colSpan={5} className="p-3 text-xs text-muted-foreground">
                    No verified direct costs recorded yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        <form
          key={editingCost ?? "new"}
          className="mt-3 border border-border p-4"
          onSubmit={submitCost}
        >
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
            <label className="text-xs">
              Date
              <Input name="date" type="date" defaultValue={cost?.date ?? today()} required />
            </label>
            <label className="text-xs">
              Vendor / payee
              <Input
                name="vendor"
                defaultValue={cost?.vendor ?? ""}
                required
                placeholder="Blue Sky, Four Hands…"
              />
            </label>
            <label className="text-xs">
              Category
              <select
                name="category"
                className={field}
                defaultValue={cost?.category ?? DIRECT_COST_CATEGORIES[0]}
              >
                {DIRECT_COST_CATEGORIES.map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </select>
            </label>
            <label className="text-xs">
              Actual USD
              <Input name="amount" defaultValue={cost?.amount ?? ""} inputMode="decimal" required />
            </label>
            <label className="text-xs">
              Invoice / order / receipt reference
              <Input name="reference" defaultValue={cost?.reference ?? ""} required />
            </label>
          </div>
          <div className="mt-3 flex gap-2">
            <Button type="submit" size="sm">
              {editingCost ? "Update cost" : "Add verified cost"}
            </Button>
            {editingCost && (
              <Button
                variant="outline"
                type="button"
                size="sm"
                onClick={() => setEditingCost(null)}
              >
                Cancel
              </Button>
            )}
          </div>
        </form>
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <Button
            variant="outline"
            size="sm"
            onClick={() => editValue({ costs_reviewed_through: today() })}
          >
            Mark direct costs reconciled through today
          </Button>
          {value.costs_reviewed_through && (
            <button
              className="text-xs underline"
              onClick={() => editValue({ costs_reviewed_through: null })}
            >
              Reopen cost review
            </button>
          )}
          <span className="text-xs text-muted-foreground">
            Use only after checking merchandise, freight, service providers and labor, including
            known unpaid direct expenses.
          </span>
        </div>
      </div>
      {error && (
        <p role="alert" className="mt-3 text-sm text-destructive">
          {error}
        </p>
      )}
      {draft && (
        <p className="text-xs mt-3 text-muted-foreground">
          You have unsaved reconciliation changes. Save the review to update the financials
          dashboard.
        </p>
      )}
    </section>
  );
}
