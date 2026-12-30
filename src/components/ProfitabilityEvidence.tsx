import { Link } from "@tanstack/react-router";
import type { FinancialInvoice } from "@/lib/db";
import { formatMoney } from "@/lib/money";
import {
  calculateProjectProfitability,
  directCostNet,
  DIRECT_COST_CATEGORIES,
  invoiceDate,
  profitabilityInvoiceEvidence,
  type InvoiceEvidenceStatus,
  type ProfitabilityInput,
} from "@/lib/projectProfitability";
import { stripePaidReceipt } from "@/lib/stripePaidReceipts";

/** References stay text unless they contain an actual safe HTTPS source or a recorded Stripe ID. */
export function evidenceSourceParts(value: string) {
  const links = new Map<string, string>();
  const add = (raw: string) => {
    try {
      const url = new URL(raw);
      if (url.protocol !== "https:" || url.username || url.password) return;
      if (/^(buy|checkout)\.stripe\.com$/i.test(url.hostname)) return;
      const label =
        url.hostname === "mail.google.com"
          ? "Open email"
          : url.hostname === "dashboard.stripe.com"
            ? "Stripe payment"
            : url.hostname === "pay.stripe.com"
              ? "Stripe receipt"
              : url.hostname === "drive.google.com" || url.hostname === "docs.google.com"
                ? "Open document"
                : "Open source (" + url.hostname + ")";
      links.set(url.href, label);
    } catch {
      /* Keep unsupported or malformed references as plain text. */
    }
  };
  const note = value.replace(/https:\/\/[^\s<>]+/gi, (raw) => {
    const url = raw.replace(/[),.;]+$/, "");
    const tail = raw.slice(url.length);
    add(url);
    return links.has(url) || [...links.keys()].some((key) => key === url || key === url + "/")
      ? tail
      : raw;
  });
  // Payment processing references often have the actual intent ID but not an explicit URL.
  for (const id of value.match(/\bpi_[A-Za-z0-9]+\b/g) ?? []) {
    add("https://dashboard.stripe.com/payments/" + id);
  }
  return {
    note: note
      .replace(/\s+;\s*(;\s*)*/g, " · ")
      .replace(/[·;\s]+$/, "")
      .trim(),
    links: [...links].map(([url, label]) => ({ url, label })),
  };
}

export function EvidenceSource({
  reference,
  additionalLinks = [],
}: {
  reference?: string | null;
  additionalLinks?: string[];
}) {
  const { note, links } = evidenceSourceParts([reference ?? "", ...additionalLinks].join(" "));
  if (!note && !links.length)
    return <span className="text-xs text-muted-foreground">No source recorded</span>;
  return (
    <div className="space-y-1">
      {note && (
        <p className="whitespace-pre-wrap break-words text-xs leading-relaxed text-muted-foreground">
          {note}
        </p>
      )}
      {links.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {links.map(({ url, label }, index) => (
            <a
              key={url}
              href={url}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 rounded-sm border border-border px-2 py-1 text-xs text-ink hover:border-ink hover:underline"
              aria-label={label + " " + (index + 1)}
            >
              {label} ↗
            </a>
          ))}
        </div>
      )}
    </div>
  );
}
const statusLabels: Record<InvoiceEvidenceStatus, string> = {
  included: "Included",
  excluded: "Excluded",
  "needs-review": "Needs review",
  "duplicate-payment": "Duplicate payment",
};

function InvoiceStatus({
  status,
  unassigned,
}: {
  status: InvoiceEvidenceStatus;
  unassigned?: boolean;
}) {
  const style =
    status === "included"
      ? "border-emerald-200 text-emerald-800 bg-emerald-50"
      : status === "excluded"
        ? "border-border text-muted-foreground bg-bone/30"
        : "border-amber-200 text-amber-900 bg-amber-50";
  return (
    <span className={"inline-block rounded-sm border px-2 py-1 text-xs " + style}>
      {unassigned ? "Unassigned" : statusLabels[status]}
    </span>
  );
}

export function ProfitabilityEvidence({
  invoices,
  state,
  inRange,
  projectId,
  unassigned = false,
}: {
  invoices: FinancialInvoice[];
  state: ProfitabilityInput | null;
  inRange?: (date: string) => boolean;
  projectId?: string;
  unassigned?: boolean;
}) {
  const rows = profitabilityInvoiceEvidence(invoices, state, inRange);
  const result = calculateProjectProfitability(invoices, state, inRange);
  const costs = [...(state?.direct_costs ?? [])]
    .filter((c) => !inRange || inRange(c.date))
    .sort(
      (a, b) =>
        a.category.localeCompare(b.category) ||
        b.date.localeCompare(a.date) ||
        a.vendor.localeCompare(b.vendor),
    );
  return (
    <div className="space-y-5">
      {!unassigned && (
        <div className="grid gap-2 sm:grid-cols-3">
          <div className="border border-border bg-background p-3">
            <div className="eyebrow">Reviewed invoice revenue</div>
            <div className="font-display text-2xl mt-1">
              {result.included ? formatMoney(result.revenue) : "Not verified"}
            </div>
          </div>
          <div className="border border-border bg-background p-3">
            <div className="eyebrow">Recorded direct costs</div>
            <div className="font-display text-2xl mt-1">
              {costs.length ? formatMoney(result.directCosts) : "Not documented"}
            </div>
          </div>
          <div className="border border-border bg-background p-3">
            <div className="eyebrow">
              {result.complete ? "Gross profit before overhead" : "Revenue less recorded costs"}
            </div>
            <div className="font-display text-2xl mt-1">
              {result.included ? formatMoney(result.revenue - result.directCosts) : "Not available"}
            </div>
            {!result.complete && (
              <p className="text-xs text-amber-900 mt-1">Incomplete — not final profit</p>
            )}
          </div>
        </div>
      )}
      <section aria-label={unassigned ? "Unassigned invoice records" : "Invoice source detail"}>
        <h3 className="font-medium text-base">Invoice &amp; receipt sources ({rows.length})</h3>
        <p className="text-xs text-muted-foreground mt-1">
          {unassigned
            ? "These original invoice records have no Studio project assignment. Their figures are not included in project totals."
            : "The review disposition determines whether the invoice contributes to pre-tax project revenue. Recorded gross paid and balance are original ledger amounts, not bank settlement."}
        </p>
        <div className="mt-3 overflow-x-auto border border-border">
          <table className="w-full text-sm">
            <thead className="text-left bg-bone/30 text-xs text-muted-foreground">
              <tr>
                <th className="p-3 min-w-[220px]">Invoice / receipt</th>
                <th className="p-3 min-w-[240px]">Source &amp; review evidence</th>
                <th className="p-3 text-right">Invoice total</th>
                <th className="p-3 text-right">Recorded paid</th>
                <th className="p-3 text-right">Balance</th>
                <th className="p-3 text-right">Included revenue</th>
              </tr>
            </thead>
            <tbody>
              {rows.map(({ invoice, ledger, review, savedReview, status }) => {
                const receipt = stripePaidReceipt(invoice);
                const extraLinks = receipt
                  ? [
                      receipt.receiptUrl ??
                        "https://dashboard.stripe.com/payments/" + receipt.paymentIntentId,
                    ]
                  : [];
                return (
                  <tr key={invoice.id} className="border-t border-border align-top">
                    <td className="p-3">
                      <div className="font-medium break-words">
                        {invoice.file_name || "Untitled invoice"}
                      </div>
                      <div className="text-xs mt-1 text-muted-foreground">
                        {invoiceDate(invoice)} · {receipt ? "Stripe receipt" : "Studio invoice"}
                      </div>
                      <div className="text-xs text-muted-foreground">
                        {[invoice.client_name, invoice.provider_name].filter(Boolean).join(" · ")}
                      </div>
                      <div className="mt-2">
                        <InvoiceStatus status={status} unassigned={unassigned} />
                      </div>
                      {projectId && (
                        <Link
                          to="/projects/$id/financials"
                          params={{ id: projectId }}
                          hash={"financial-invoice-" + invoice.id}
                          className="mt-2 inline-block text-xs underline"
                        >
                          Open invoice record ↗
                        </Link>
                      )}
                    </td>
                    <td className="p-3">
                      <EvidenceSource
                        reference={savedReview?.source}
                        additionalLinks={extraLinks}
                      />
                      {savedReview && !review && (
                        <p className="text-xs text-amber-900 mt-2">
                          Review no longer matches the recorded invoice; verify before including.
                        </p>
                      )}
                      {status === "duplicate-payment" && (
                        <p className="text-xs text-amber-900 mt-2">
                          Payment already represented by another included record; excluded from
                          totals.
                        </p>
                      )}
                    </td>
                    <td className="p-3 text-right whitespace-nowrap">
                      {formatMoney(ledger.adjustedTotal)}
                    </td>
                    <td className="p-3 text-right whitespace-nowrap">
                      {formatMoney(ledger.netPaid)}
                    </td>
                    <td className="p-3 text-right whitespace-nowrap">
                      {formatMoney(ledger.balanceDue)}
                    </td>
                    <td className="p-3 text-right whitespace-nowrap font-medium">
                      {!unassigned && status === "included" ? formatMoney(review!.revenue!) : "—"}
                    </td>
                  </tr>
                );
              })}
              {!rows.length && (
                <tr>
                  <td colSpan={6} className="p-5 text-sm text-muted-foreground">
                    No invoice records in this date range.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>
      {!unassigned && (
        <section aria-label="Expense source detail">
          <h3 className="font-medium text-base">Direct expense sources ({costs.length})</h3>
          <p className="text-xs mt-1 text-muted-foreground">
            Actual documented expenses by category and vendor, including credits. No source or date
            has been changed.
          </p>
          {!!costs.length && (
            <div className="mt-3 flex flex-wrap gap-2">
              {DIRECT_COST_CATEGORIES.filter((category) =>
                costs.some((cost) => cost.category === category),
              ).map((category) => (
                <div key={category} className="border border-border bg-background p-2 text-xs">
                  <span className="text-muted-foreground">{category}</span>
                  <div className="font-medium">{formatMoney(result.costBreakdown[category])}</div>
                </div>
              ))}
            </div>
          )}
          <div className="mt-3 overflow-x-auto border border-border">
            <table className="w-full text-sm">
              <thead className="text-left text-xs text-muted-foreground bg-bone/30">
                <tr>
                  <th className="p-3">Date</th>
                  <th className="p-3 min-w-[160px]">Vendor / category</th>
                  <th className="p-3 min-w-[280px]">Invoice / receipt reference &amp; source</th>
                  <th className="p-3 text-right">Net direct cost</th>
                </tr>
              </thead>
              <tbody>
                {costs.map((cost) => (
                  <tr key={cost.id} className="border-t border-border align-top">
                    <td className="p-3 whitespace-nowrap">{cost.date}</td>
                    <td className="p-3">
                      <div className="font-medium">{cost.vendor}</div>
                      <div className="text-xs text-muted-foreground">{cost.category}</div>
                    </td>
                    <td className="p-3">
                      <EvidenceSource reference={cost.reference} />
                      <div className="mt-1 break-all text-xs text-muted-foreground">
                        Ref: {cost.id}
                      </div>
                    </td>
                    <td className="p-3 text-right whitespace-nowrap font-medium">
                      {formatMoney(directCostNet(cost))}
                    </td>
                  </tr>
                ))}
                {!costs.length && (
                  <tr>
                    <td colSpan={4} className="p-5 text-sm text-muted-foreground">
                      No documented expenses in this period. This is not evidence that costs were
                      zero.
                    </td>
                  </tr>
                )}
              </tbody>
              {!!costs.length && (
                <tfoot className="border-t border-border bg-bone/30">
                  <tr>
                    <th colSpan={3} className="p-3 text-left font-medium">
                      Recorded net expenses
                    </th>
                    <td className="p-3 text-right font-medium">
                      {formatMoney(result.directCosts)}
                    </td>
                  </tr>
                </tfoot>
              )}
            </table>
          </div>
        </section>
      )}
    </div>
  );
}
