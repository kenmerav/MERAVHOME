import { useMemo, useState, type FormEvent } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import type { FinancialInvoice, Project } from "@/lib/db";
import type { ProjectProfitability } from "@/lib/projectProfitability";
import { invoiceDate } from "@/lib/projectProfitability";
import { buildAnnualReporting, type ReportingEntry } from "@/lib/annualFinancialReporting";
import {
  listAnnualFinancialReporting,
  listAnnualCostClassifications,
  saveAnnualLabor,
} from "@/lib/annualFinancialReportingDb";
import {
  COST_BUCKETS,
  COST_BUCKET_LABELS,
  summarizeClassifiedCosts,
} from "@/lib/financialCostClassification";
import { parseQuotedLineTotal, formatMoney } from "@/lib/money";
import { EvidenceSource, ProfitabilityEvidence } from "./ProfitabilityEvidence";

function Stat({ label, value, note }: { label: string; value: number | null; note?: string }) {
  return (
    <div className="border border-border bg-background p-4">
      <div className="eyebrow">{label}</div>
      <div className="mt-1 font-display text-2xl">
        {value === null ? "Not verified" : formatMoney(value)}
      </div>
      {note && <p className="mt-1 text-xs text-muted-foreground">{note}</p>}
    </div>
  );
}

type CostSummary = ReturnType<typeof summarizeClassifiedCosts>;
function ExpenseBuckets({
  summary,
  heading,
  total,
}: {
  summary: CostSummary | null;
  heading: string;
  total: number;
}) {
  return (
    <div className="mt-4">
      <div className="flex flex-wrap justify-between gap-2 items-baseline mb-2">
        <h3 className="font-medium">{heading}</h3>
        <span className="text-xs text-muted-foreground">
          Total documented direct expenses: {formatMoney(total)}
        </span>
      </div>
      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
        {COST_BUCKETS.map((bucket) => (
          <Stat
            key={bucket}
            label={COST_BUCKET_LABELS[bucket]}
            value={summary ? summary.buckets[bucket] : null}
          />
        ))}
      </div>
      <p className="text-xs mt-2 text-muted-foreground">
        Categories allocate already-recorded expenses and credits; they are not additional cost.
        {summary
          ? " " +
            summary.unclassifiedCount +
            " source line(s) have some amount in Other / unclassified."
          : " Category evidence is unavailable."}
        Missing vendor costs remain unverified, not zero.
      </p>
      {summary && (summary.issues.length > 0 || Math.abs(summary.netTotal - total) > 0.005) && (
        <p role="status" className="mt-2 text-xs text-amber-900">
          {summary.issues.length} invalid classification(s) are held in Other / unclassified.
          {Math.abs(summary.netTotal - total) > 0.005 &&
            " Expense category totals need reconciliation to the source ledger."}
        </p>
      )}
    </div>
  );
}

function ClassifiedExpenseEvidence({ summary }: { summary: CostSummary }) {
  return (
    <details className="mt-3 border border-border p-3 bg-background">
      <summary className="cursor-pointer text-sm font-medium">
        Show furniture / materials and other cost allocations by source
      </summary>
      <div className="mt-2 overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="text-left text-xs text-muted-foreground">
            <tr>
              <th className="p-2">Expense source</th>
              <th className="p-2">Breakdown</th>
              <th className="p-2">Classification evidence</th>
            </tr>
          </thead>
          <tbody>
            {summary.lines.map((line, index) => (
              <tr className="border-t border-border align-top" key={line.cost.id + ":" + index}>
                <td className="p-2">
                  <p className="font-medium">{line.cost.vendor}</p>
                  <p className="text-xs">
                    {line.cost.date} · {line.cost.id}
                  </p>
                  <EvidenceSource reference={line.cost.reference} />
                </td>
                <td className="p-2 text-xs space-y-1">
                  {line.allocations.map(({ bucket, amount }) => (
                    <p key={bucket}>
                      {COST_BUCKET_LABELS[bucket]}:{" "}
                      <span className="font-medium">{formatMoney(amount)}</span>
                    </p>
                  ))}
                </td>
                <td className="p-2 text-xs">
                  {line.source && <EvidenceSource reference={line.source} />}
                  {line.status === "source-category" && (
                    <p className="text-muted-foreground">Existing verified expense category.</p>
                  )}
                  {line.status === "unclassified" && (
                    <p className="text-amber-900">Exact product category not verified.</p>
                  )}
                  {line.issue && <p className="text-amber-900">{line.issue}</p>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </details>
  );
}

function LaborEditor({ year, labor }: { year: number; labor: ReportingEntry | null }) {
  const client = useQueryClient();
  const [value, setValue] = useState(labor?.amount != null ? String(labor.amount) : "");
  const [source, setSource] = useState(labor?.source ?? "");
  const [complete, setComplete] = useState(labor?.details.complete === true);
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState("");
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setStatus("");
    try {
      const parsed = parseQuotedLineTotal(value);
      if (parsed === null || !source.trim()) throw new Error("Enter an amount and actual source.");
      setSaving(true);
      await saveAnnualLabor(year, parsed, source, complete, labor);
      await client.invalidateQueries({ queryKey: ["annualFinancialReporting", year] });
      setStatus("Saved annual labor separately. No invoice or project records changed.");
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "Labor could not be saved.");
    } finally {
      setSaving(false);
    }
  }
  return (
    <details className="mt-4 border-t border-border pt-3">
      <summary className="cursor-pointer font-medium text-sm">
        Enter or reconcile one annual payroll / internal labor total
      </summary>
      <form onSubmit={submit} className="mt-3 space-y-3">
        <p className="text-xs text-muted-foreground">
          Enter documented company payroll, including employer costs as appropriate. Do not allocate
          it across projects. Leave coverage incomplete until the entire year is reviewed.
        </p>
        <div className="grid gap-3 md:grid-cols-[200px_1fr]">
          <label className="space-y-1 text-sm">
            <span>Annual amount</span>
            <input
              required
              inputMode="decimal"
              className="h-10 w-full border border-border px-3"
              value={value}
              onChange={(event) => setValue(event.target.value)}
              placeholder="0.00"
            />
          </label>
          <label className="space-y-1 text-sm">
            <span>Actual payroll report / receipt reference</span>
            <textarea
              required
              className="min-h-20 w-full border border-border px-3 py-2"
              value={source}
              onChange={(event) => setSource(event.target.value)}
              placeholder="Source and coverage period"
            />
          </label>
        </div>
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={complete}
            onChange={(event) => setComplete(event.target.checked)}
          />
          I verified all internal payroll and labor expense for this year.
        </label>
        <button
          disabled={saving}
          className="border border-ink bg-ink text-primary-foreground px-4 py-2 text-sm disabled:opacity-50"
          type="submit"
        >
          {saving ? "Saving…" : "Save annual labor record"}
        </button>
        {status && (
          <p className="text-sm text-muted-foreground" role="status">
            {status}
          </p>
        )}
      </form>
    </details>
  );
}

/** Separate and private annual management view. The original financials table remains below it. */
export function AnnualFinancialReporting({
  projects,
  invoices,
  reviews,
  baseUnavailable,
}: {
  projects: Project[];
  invoices: FinancialInvoice[];
  reviews: ProjectProfitability[];
  baseUnavailable: boolean;
}) {
  const [year, setYear] = useState(2026);
  const [search, setSearch] = useState("");
  const [open, setOpen] = useState<string[]>([]);
  const {
    data: entries = [],
    isPending,
    isError,
  } = useQuery({
    queryKey: ["annualFinancialReporting", year],
    queryFn: () => listAnnualFinancialReporting(year),
  });
  const {
    data: classifications = [],
    isPending: classificationsPending,
    isError: classificationsError,
  } = useQuery({
    queryKey: ["annualFinancialCostClassifications", year],
    queryFn: () => listAnnualCostClassifications(year),
  });
  const years = useMemo(
    () =>
      [
        ...new Set([
          2026,
          new Date().getFullYear(),
          ...invoices.map((invoice) => Number(invoiceDate(invoice).slice(0, 4))),
          ...reviews.flatMap((review) =>
            review.direct_costs.map((cost) => Number(cost.date.slice(0, 4))),
          ),
        ]),
      ]
        .filter((year) => Number.isInteger(year) && year >= 2000 && year <= 2100)
        .sort((a, b) => b - a),
    [invoices, reviews],
  );
  const report = useMemo(
    () => buildAnnualReporting(year, projects, invoices, reviews, entries),
    [year, projects, invoices, reviews, entries],
  );
  const ready = !baseUnavailable && !isPending && !isError;
  const classified = !classificationsPending && !classificationsError;
  const companyCosts = useMemo(
    () =>
      summarizeClassifiedCosts(
        year,
        report.rows.flatMap((row) => row.state.direct_costs),
        classifications,
      ),
    [year, report.rows, classifications],
  );
  const costsByGroup = useMemo(
    () =>
      new Map(
        report.rows.map((row) => [
          row.key,
          summarizeClassifiedCosts(year, row.state.direct_costs, classifications),
        ]),
      ),
    [year, report.rows, classifications],
  );

  const term = search.trim().toLowerCase();
  const rows = report.rows.filter(
    (row) =>
      !term ||
      [
        row.name,
        ...row.projects.flatMap((project) => [project.name, project.client_name]),
        ...row.entries.flatMap((entry) => [entry.entry_key, entry.source]),
      ].some((part) => part.toLowerCase().includes(term)),
  );
  const annualDate = (date: string) => date.startsWith(String(year) + "-");
  return (
    <section
      className="mb-12 border border-border bg-bone/20 p-5 lg:p-7"
      id="annual-financial-reconciliation"
    >
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="eyebrow mb-2">Management reporting · original records preserved</div>
          <h2 className="font-display text-3xl lg:text-4xl">Annual reconciliation</h2>
          <p className="mt-2 text-sm text-muted-foreground max-w-3xl">
            Verified project groups, historical receipt assignments, additional expense evidence and
            company-wide overhead. Original project, invoice and payment records remain separate and
            unchanged. This annual view is independent of the source-record filters below.
          </p>
        </div>
        <label className="space-y-1">
          <span className="eyebrow block">Report year</span>
          <select
            className="h-11 border border-border bg-background px-4"
            value={year}
            onChange={(event) => {
              setYear(Number(event.target.value));
              setOpen([]);
              setSearch("");
            }}
          >
            {years.map((option) => (
              <option value={option} key={option}>
                {option}
              </option>
            ))}
          </select>
        </label>
      </div>
      {!ready ? (
        <p role="status" className="mt-5 text-amber-900">
          {isError
            ? "Annual reporting evidence could not be loaded; no totals are available."
            : "Loading annual reconciliation…"}
        </p>
      ) : (
        <>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4 mt-6">
            <Stat
              label="Verified pre-tax revenue"
              value={report.totals.revenue}
              note={
                report.totals.incrementalRevenue > 0
                  ? "Includes separately verified incremental pre-tax revenue."
                  : "Reviewed invoice value, not cash deposits."
              }
            />
            <Stat
              label="Mapped gross receipts"
              value={report.totals.mappedReceipts}
              note={
                report.mappedCount +
                " source receipt(s) · Stripe " +
                formatMoney(report.totals.mappedStripeReceipts) +
                " · Other " +
                formatMoney(report.totals.mappedOtherReceipts) +
                ". Not automatically revenue."
              }
            />
            <Stat
              label="Documented direct expenses"
              value={report.totals.costs}
              note="Includes additional reconciled vendor expenses; coverage remains provisional."
            />
            <Stat
              label="Provisional project remainder"
              value={report.totals.revenue - report.totals.costs}
              note="Before company labor and overhead; not final gross profit."
            />
          </div>
          <ExpenseBuckets
            heading="Project direct expense categories"
            summary={classified ? companyCosts : null}
            total={report.totals.costs}
          />
          {classificationsError && (
            <p role="status" className="text-xs text-amber-900 mt-1">
              Cost classifications could not be loaded. Original documented expense totals remain
              available.
            </p>
          )}

          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4 mt-3">
            <Stat
              label="Company labor / payroll"
              value={report.labor?.amount ?? null}
              note={
                report.labor?.details.complete === true
                  ? "Annual total verified"
                  : "Documented minimum / incomplete"
              }
            />
            <Stat
              label="Other documented overhead"
              value={
                report.overhead.some((entry) => entry !== report.labor)
                  ? report.totals.knownOverhead - (report.labor?.amount ?? 0)
                  : null
              }
              note={
                report.overheadComplete ? "Annual overhead verified" : "Awaiting complete records"
              }
            />
            <Stat
              label="Final project gross profit"
              value={report.totals.grossProfit}
              note={
                report.complete
                  ? "All project reviews completed."
                  : "Open reconciliation and cost coverage remain."
              }
            />
            <Stat
              label="Net operating profit"
              value={report.netProfit}
              note={
                report.netProfit === null
                  ? "No final total until project and company cost coverage is verified."
                  : "After verified company-wide overhead."
              }
            />
          </div>
          <p className="mt-3 text-sm text-muted-foreground">
            Revenue less recorded direct expenses and documented company overhead:{" "}
            <strong>
              {formatMoney(
                report.totals.revenue - report.totals.costs - report.totals.knownOverhead,
              )}
            </strong>
            . This is a provisional management subtotal, not net income or a completed annual
            P&amp;L.
          </p>
          <div className="mt-5 border border-border bg-background p-4">
            <h3 className="font-medium">Company expenses · not allocated to projects</h3>
            {!!report.overhead.length && (
              <div className="mt-3 space-y-3">
                {report.overhead.map((entry) => (
                  <div
                    key={entry.entry_key}
                    className="grid gap-2 border-b border-border pb-3 md:grid-cols-[1fr_130px_1fr]"
                  >
                    <div>
                      <div className="text-sm font-medium">
                        {entry === report.labor
                          ? "Internal labor / payroll"
                          : String(entry.details.category ?? entry.entry_key)}
                      </div>
                      <div className="text-xs text-amber-900">
                        {entry.details.complete === true
                          ? "Verified"
                          : "Documented minimum / incomplete"}
                      </div>
                    </div>
                    <div className="font-medium text-sm">{formatMoney(entry.amount!)}</div>
                    <div>
                      <EvidenceSource reference={entry.source} />
                      {typeof entry.details.notes === "string" && (
                        <p className="text-xs mt-1 text-muted-foreground">{entry.details.notes}</p>
                      )}
                      {Array.isArray(entry.details.pay_periods) && (
                        <details className="mt-2">
                          <summary className="cursor-pointer text-xs">
                            Verified payroll period sources
                          </summary>
                          <ul className="mt-2 text-xs space-y-2">
                            {entry.details.pay_periods.map((period, index) => {
                              const p = period as {
                                period?: string;
                                cost?: number;
                                source?: string;
                              };
                              return (
                                <li key={index}>
                                  {p.period} ·{" "}
                                  {typeof p.cost === "number" ? formatMoney(p.cost) : "—"}
                                  <EvidenceSource reference={p.source} />
                                </li>
                              );
                            })}
                          </ul>
                        </details>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
            {!report.overhead.length && (
              <p className="mt-2 text-xs text-muted-foreground">
                Company payroll and overhead are not yet documented.
              </p>
            )}
            <LaborEditor
              key={year + ":" + (report.labor?.updated_at ?? "new")}
              year={year}
              labor={report.labor}
            />
          </div>

          <div className="flex flex-wrap justify-between items-end gap-4 mt-8">
            <div>
              <h3 className="font-display text-2xl">Reconciled project groups</h3>
              <p className="text-xs text-muted-foreground mt-1">
                {report.rows.length} reporting group(s) with activity ·{" "}
                {report.unresolvedUnassigned.length} source invoice/receipt record(s) still
                unassigned.
              </p>
            </div>
            <label className="text-sm">
              <span className="sr-only">Search annual project groups</span>
              <input
                className="h-10 w-72 border border-border bg-background px-3"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Find project, group or source…"
              />
            </label>
          </div>
          <div className="mt-3 overflow-x-auto border border-border bg-background">
            <table className="w-full text-sm">
              <thead className="border-b border-border bg-bone/50 text-left text-xs text-muted-foreground">
                <tr>
                  <th className="p-3">Project reporting group</th>
                  <th className="p-3 text-right">Reviewed revenue (pre-tax)</th>
                  <th className="p-3 text-right">Historical mapped cash (gross)</th>
                  <th className="p-3 text-right">Furniture &amp; furnishings</th>
                  <th className="p-3 text-right">Construction materials &amp; fixtures</th>
                  <th className="p-3 text-right">Direct expenses (total)</th>
                  <th className="p-3 text-right">Provisional remainder</th>
                  <th className="p-3">Review status</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <GroupRows
                    key={row.key}
                    row={row}
                    costSummary={classified ? (costsByGroup.get(row.key) ?? null) : null}
                    open={open.includes(row.key)}
                    onToggle={() =>
                      setOpen((current) =>
                        current.includes(row.key)
                          ? current.filter((key) => key !== row.key)
                          : [...current, row.key],
                      )
                    }
                    inRange={annualDate}
                  />
                ))}
                {!rows.length && (
                  <tr>
                    <td colSpan={8} className="p-6 text-center text-muted-foreground">
                      No documented project activity matches.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          {(report.flags.length > 0 ||
            report.warnings.length > 0 ||
            report.unresolvedUnassigned.length > 0) && (
            <details className="mt-5 border border-amber-200 bg-amber-50/70 p-4" open>
              <summary className="cursor-pointer font-medium text-amber-900">
                Open exceptions · {report.flags.length + report.warnings.length} reconciliation
                flag(s), {report.unresolvedUnassigned.length} unassigned source record(s)
              </summary>
              <div className="mt-3 space-y-3">
                {report.flags.map((entry) => (
                  <div key={entry.entry_key}>
                    <p className="text-sm font-medium">
                      {entry.report_group ?? String(entry.details.label ?? entry.entry_key)}
                    </p>
                    {entry.amount !== null && (
                      <p className="text-xs text-muted-foreground">
                        {formatMoney(entry.amount)} · not automatically included
                      </p>
                    )}
                    <EvidenceSource reference={entry.source} />
                  </div>
                ))}
                {report.warnings.map((warning, index) => (
                  <p key={index} className="text-xs">
                    {warning}
                  </p>
                ))}
                {!!report.unresolvedUnassigned.length && (
                  <p className="text-xs">
                    Unassigned original records remain visible in the source table below. Their
                    amounts have not been automatically treated as revenue.
                  </p>
                )}
              </div>
            </details>
          )}
        </>
      )}
    </section>
  );
}

type ReportingRow = ReturnType<typeof buildAnnualReporting>["rows"][number];
function GroupRows({
  row,
  costSummary,
  open,
  onToggle,
  inRange,
}: {
  row: ReportingRow;
  costSummary: CostSummary | null;
  open: boolean;
  onToggle: () => void;
  inRange: (date: string) => boolean;
}) {
  return (
    <>
      <tr className="border-b border-border">
        <td className="p-3 min-w-[210px]">
          <button
            type="button"
            aria-expanded={open}
            className="font-display text-xl text-left hover:underline"
            onClick={onToggle}
          >
            {open ? "▾ " : "▸ "}
            {row.name}
          </button>
          <div className="mt-1 text-xs text-muted-foreground">
            {row.projects.length
              ? row.projects.length + " original project record(s)"
              : "Historical report-only group"}
          </div>
        </td>
        <td className="p-3 text-right whitespace-nowrap">
          {row.included || row.incrementalRevenue ? formatMoney(row.revenue) : "Not verified"}
        </td>
        <td className="p-3 text-right whitespace-nowrap">
          {row.receipts.length ? formatMoney(row.mappedReceipts) : "—"}
        </td>
        <td className="p-3 text-right whitespace-nowrap">
          {costSummary && row.state.direct_costs.length
            ? formatMoney(costSummary.buckets.furniture)
            : "—"}
        </td>
        <td className="p-3 text-right whitespace-nowrap">
          {costSummary && row.state.direct_costs.length
            ? formatMoney(costSummary.buckets.construction_materials)
            : "—"}
        </td>
        <td className="p-3 text-right whitespace-nowrap">
          {row.state.direct_costs.length ? formatMoney(row.directCosts) : "Not documented"}
        </td>
        <td className="p-3 text-right whitespace-nowrap">
          {row.included || row.incrementalRevenue
            ? formatMoney(row.revenue - row.directCosts)
            : "—"}
        </td>
        <td className="p-3 text-xs">
          {row.complete ? (
            <span>Verified · {formatMoney(row.grossProfit!)} profit</span>
          ) : (
            <span className="text-amber-900">Incomplete</span>
          )}
        </td>
      </tr>
      {open && (
        <tr className="border-b border-border bg-bone/20">
          <td colSpan={8} className="p-4 space-y-4">
            {!!row.projects.length && (
              <div className="flex flex-wrap gap-2">
                {row.projects.map((project) => (
                  <Link
                    key={project.id}
                    to="/projects/$id/financials"
                    params={{ id: project.id }}
                    className="text-xs border border-border bg-background p-2 hover:underline"
                  >
                    {project.name} ↗
                  </Link>
                ))}
              </div>
            )}
            {!!row.issues.length && (
              <div className="space-y-1 text-xs text-amber-900">
                {row.issues.map((issue, index) => (
                  <p key={index}>{issue}</p>
                ))}
              </div>
            )}
            {!!row.entries.filter((entry) => entry.entry_type === "project_group").length && (
              <div>
                <h4 className="text-sm font-medium">Reporting group evidence</h4>
                {row.entries
                  .filter((entry) => entry.entry_type === "project_group")
                  .map((entry) => (
                    <EvidenceSource key={entry.entry_key} reference={entry.source} />
                  ))}
              </div>
            )}
            {!!row.receipts.length && (
              <div>
                <h4 className="font-medium">Historical receipts reconciled for reporting</h4>
                <p className="text-xs text-muted-foreground mt-1">
                  Gross cash receipts are not assumed to be additional pre-tax invoice revenue.
                </p>
                <div className="mt-2 overflow-x-auto border border-border bg-background">
                  <table className="w-full text-sm">
                    <thead className="text-left text-xs text-muted-foreground">
                      <tr>
                        <th className="p-3">Source / verified payment</th>
                        <th className="p-3 text-right">Gross receipt</th>
                        <th className="p-3">Revenue treatment</th>
                      </tr>
                    </thead>
                    <tbody>
                      {row.receipts.map(({ entry, represented, includedRevenue }) => (
                        <tr key={entry.entry_key} className="border-t border-border align-top">
                          <td className="p-3">
                            <div className="text-xs mb-1">
                              {String(entry.details.date ?? "")} ·{" "}
                              {String(
                                entry.details.payment_method ??
                                  (entry.details.payment_intent_id ? "Stripe" : "Other"),
                              )}{" "}
                              · {String(entry.details.payment_intent_id ?? entry.entry_key)}
                            </div>
                            {typeof entry.details.notes === "string" && (
                              <p className="text-xs text-muted-foreground mb-1">
                                {entry.details.notes}
                              </p>
                            )}
                            <EvidenceSource
                              reference={entry.source}
                              additionalLinks={
                                typeof entry.details.payment_intent_id === "string"
                                  ? [
                                      "https://dashboard.stripe.com/payments/" +
                                        entry.details.payment_intent_id,
                                    ]
                                  : []
                              }
                            />
                          </td>
                          <td className="p-3 text-right whitespace-nowrap">
                            {formatMoney(entry.amount!)}
                          </td>
                          <td className="p-3 text-xs">
                            {represented
                              ? "Already represented by reviewed invoice"
                              : includedRevenue !== null
                                ? "Verified incremental pre-tax revenue: " +
                                  formatMoney(includedRevenue)
                                : "Mapped cash only; invoice/tax basis not verified"}
                            {entry.details.credit_applied_verified === true &&
                              typeof entry.details.credit_applied === "number" &&
                              entry.details.credit_applied > 0 && (
                                <p className="mt-1 text-muted-foreground">
                                  Client credit applied: {formatMoney(entry.details.credit_applied)}{" "}
                                  (not new cash).
                                </p>
                              )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
            <ExpenseBuckets
              heading="Direct expense categories for this project group"
              summary={costSummary}
              total={row.directCosts}
            />
            {costSummary && costSummary.lines.length > 0 && (
              <ClassifiedExpenseEvidence summary={costSummary} />
            )}
            <div>
              <h4 className="font-medium mb-2">Reviewed invoice and documented expense sources</h4>
              <ProfitabilityEvidence invoices={row.invoices} state={row.state} inRange={inRange} />
            </div>
          </td>
        </tr>
      )}
    </>
  );
}
