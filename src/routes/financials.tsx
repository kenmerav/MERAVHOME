import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { ArrowRight, ChevronDown, ChevronRight, Search } from "lucide-react";
import { Fragment, useMemo, useState } from "react";
import { AppShell } from "@/components/AppShell";
import { db, PROJECT_LABELS, type ProjectLabel } from "@/lib/db";
import { supabase } from "@/integrations/supabase/client";
import { canViewFinancials } from "@/lib/permissions";
import { formatMoney } from "@/lib/money";
import { calculateProjectProfitability, invoiceDate } from "@/lib/projectProfitability";
import { listProfitability, listProfitabilityInvoices } from "@/lib/projectProfitabilityDb";
import { UnassignedPaidReceipts } from "@/components/UnassignedPaidReceipts";
import { ProfitabilityEvidence } from "@/components/ProfitabilityEvidence";
import { AnnualFinancialReporting } from "@/components/AnnualFinancialReporting";

export const Route = createFileRoute("/financials")({
  head: () => ({ meta: [{ title: "Financials — MERAV Studio" }] }),
  component: FinancialsOverviewPage,
});

type DateRangePreset =
  "all" | "ytd" | "q1" | "q2" | "q3" | "q4" | "last30" | "last60" | "last90" | `year-${number}`;

const DATE_RANGE_OPTIONS: Array<{ value: DateRangePreset; label: string }> = [
  { value: "all", label: "All Time" },
  { value: "ytd", label: "YTD" },
  { value: "q1", label: "Q1" },
  { value: "q2", label: "Q2" },
  { value: "q3", label: "Q3" },
  { value: "q4", label: "Q4" },
  { value: "last30", label: "Last 30" },
  { value: "last60", label: "Last 60" },
  { value: "last90", label: "Last 90" },
];

function FinancialsOverviewPage() {
  const [dateRange, setDateRange] = useState<DateRangePreset>("all");
  const [selectedLabels, setSelectedLabels] = useState<ProjectLabel[]>([]);
  const [search, setSearch] = useState("");
  const [expanded, setExpanded] = useState<string[]>([]);
  const toggleExpanded = (id: string) =>
    setExpanded((current) =>
      current.includes(id) ? current.filter((item) => item !== id) : [...current, id],
    );
  const { data: profile, isLoading: loadingProfile } = useQuery({
    queryKey: ["currentProfile"],
    queryFn: async () => {
      const { data: sessionData } = await supabase.auth.getSession();
      const userId = sessionData.session?.user.id;
      if (!userId) return null;
      return (await supabase.from("user_profiles").select("*").eq("id", userId).maybeSingle()).data;
    },
  });
  const allowed = canViewFinancials(profile);
  const {
    data: projects = [],
    isPending: projectsPending,
    isError: projectsError,
  } = useQuery({
    queryKey: ["projects"],
    queryFn: async () => (await db.listProjects()) ?? [],
    enabled: allowed,
  });
  const {
    data: invoices = [],
    isPending: invoicesPending,
    isError: invoicesError,
  } = useQuery({
    queryKey: ["financialInvoices", "all", "profitability"],
    queryFn: () => listProfitabilityInvoices(),
    enabled: allowed,
  });
  const {
    data: reviews = [],
    isPending: reviewsPending,
    isError: reviewsError,
  } = useQuery({
    queryKey: ["projectProfitability", "all"],
    queryFn: listProfitability,
    enabled: allowed,
  });
  const yearOptions = useMemo(() => {
    const currentYear = new Date().getFullYear();
    const years = [
      ...new Set([
        currentYear,
        ...invoices.map((invoice) => Number(invoiceDate(invoice).slice(0, 4))),
        ...reviews.flatMap((review) =>
          review.direct_costs.map((cost) => Number(cost.date.slice(0, 4))),
        ),
      ]),
    ]
      .filter((year) => Number.isInteger(year) && year >= 2000 && year <= currentYear + 1)
      .sort((a, b) => b - a);
    return years.map((year) => ({ value: `year-${year}` as DateRangePreset, label: String(year) }));
  }, [invoices, reviews]);
  const selectedRange = useMemo(() => getDateRange(dateRange), [dateRange]);
  const unavailable =
    projectsPending ||
    projectsError ||
    invoicesPending ||
    invoicesError ||
    reviewsPending ||
    reviewsError;
  const inRange = (date: string) => isInDateRange(date + "T12:00:00", selectedRange);
  const unassignedInvoices = invoices.filter(
    (invoice) => !invoice.project_id && inRange(invoiceDate(invoice)),
  );
  const rows = useMemo(() => {
    const filteredProjects = selectedLabels.length
      ? projects.filter(
          (project) => project.project_label && selectedLabels.includes(project.project_label),
        )
      : projects;
    return filteredProjects
      .map((project) => {
        const state = reviews.find((r) => r.project_id === project.id) ?? null;
        const projectInvoices = invoices.filter((i) => i.project_id === project.id);
        const result = calculateProjectProfitability(projectInvoices, state, (date) =>
          isInDateRange(date + "T12:00:00", selectedRange),
        );
        return { project, state, projectInvoices, ...result };
      })
      .filter((row) => {
        const term = search.trim().toLowerCase();
        if (!term) return true;
        const dates = (date: string) => isInDateRange(date + "T12:00:00", selectedRange);
        return [
          row.project.name,
          row.project.client_name,
          ...row.projectInvoices
            .filter((invoice) => dates(invoiceDate(invoice)))
            .flatMap((invoice) => [
              invoice.file_name,
              invoice.client_name,
              invoice.provider_name,
              row.state?.invoice_reviews[invoice.id]?.source,
            ]),
          ...(row.state?.direct_costs ?? [])
            .filter((cost) => dates(cost.date))
            .flatMap((cost) => [cost.vendor, cost.category, cost.reference, cost.id]),
        ].some((value) => (value ?? "").toLowerCase().includes(term));
      })
      .sort(
        (a, b) =>
          b.revenue - a.revenue ||
          b.directCosts - a.directCosts ||
          a.project.name.localeCompare(b.project.name),
      );
  }, [projects, selectedLabels, reviews, invoices, selectedRange, search]);
  const totals = useMemo(
    () =>
      rows.reduce(
        (sum, row) => ({
          revenue: sum.revenue + row.revenue,
          paid: sum.paid + row.paid,
          due: sum.due + row.due,
          directCosts: sum.directCosts + row.directCosts,
          grossProfit: sum.grossProfit + (row.grossProfit ?? 0),
          complete: sum.complete + (row.complete ? 1 : 0),
          incomplete:
            sum.incomplete +
            (!row.complete && (row.invoiceCount > 0 || row.directCosts !== 0) ? 1 : 0),
        }),
        { revenue: 0, paid: 0, due: 0, directCosts: 0, grossProfit: 0, complete: 0, incomplete: 0 },
      ),
    [rows],
  );
  const labelBreakdown = useMemo(() => {
    const activeLabels = selectedLabels.length ? selectedLabels : PROJECT_LABELS;
    return activeLabels.map((label) => {
      const labelRows = rows.filter((row) => row.project.project_label === label);
      return {
        label,
        projectCount: labelRows.length,
        revenue: labelRows.reduce((sum, row) => sum + row.revenue, 0),
        reconciled: labelRows.filter((row) => row.complete).length,
        totalProfit: labelRows.reduce((sum, row) => sum + (row.grossProfit ?? 0), 0),
      };
    });
  }, [rows, selectedLabels]);

  const toggleLabel = (label: ProjectLabel) => {
    setSelectedLabels((current) =>
      current.includes(label) ? current.filter((item) => item !== label) : [...current, label],
    );
  };

  if (loadingProfile) {
    return (
      <AppShell>
        <div className="p-16 text-muted-foreground">Checking access...</div>
      </AppShell>
    );
  }

  if (!allowed) {
    return (
      <AppShell>
        <div className="page-pad max-w-[900px]">
          <div className="eyebrow mb-3">Restricted</div>
          <h1 className="editorial-hero text-5xl lg:text-6xl">Financials</h1>
          <p className="mt-4 text-muted-foreground max-w-xl">
            Financials are currently available only to Ken and Katie.
          </p>
        </div>
      </AppShell>
    );
  }

  return (
    <AppShell>
      <div className="page-pad max-w-[1600px]">
        <div className="mb-12">
          <div className="eyebrow mb-3">Studio</div>
          <h1 className="editorial-hero text-5xl lg:text-7xl">Financials</h1>
          <p className="mt-4 text-muted-foreground max-w-2xl">
            Project-level profitability, including source-backed revenue and actual direct expenses.
            Expand any project to see the individual invoices, vendors, source links and recorded
            amounts behind the figures.
          </p>
          {unavailable && (
            <p role="status" className="mt-3 text-amber-800">
              {projectsError || invoicesError || reviewsError
                ? "Financial reconciliation could not be loaded. No profit figures are available."
                : "Loading reconciliation data…"}
            </p>
          )}
        </div>

        <AnnualFinancialReporting
          projects={projects}
          invoices={invoices}
          reviews={reviews}
          baseUnavailable={unavailable}
        />

        <div className="mb-4">
          <div className="eyebrow">Original Studio source records</div>
          <h2 className="font-display text-3xl mt-1">Project ledger</h2>
          <p className="text-xs text-muted-foreground mt-2">
            The source-level view below is not changed by annual reporting mappings, grouped
            projects or company-wide overhead.
          </p>
        </div>

        <div className="mb-8 grid gap-4 lg:grid-cols-[260px_1fr]">
          <div>
            <label className="eyebrow mb-2 block" htmlFor="financial-date-range">
              Invoice / cost dates
            </label>
            <select
              id="financial-date-range"
              value={dateRange}
              onChange={(event) => setDateRange(event.target.value as DateRangePreset)}
              className="h-11 w-full border border-border bg-background px-3 text-sm focus:outline-none focus:ring-1 focus:ring-ink"
            >
              {[...DATE_RANGE_OPTIONS, ...yearOptions].map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <div className="mb-2 flex items-center justify-between gap-3">
              <div className="eyebrow">Project Type</div>
              {selectedLabels.length > 0 && (
                <button
                  type="button"
                  onClick={() => setSelectedLabels([])}
                  className="text-xs text-muted-foreground underline-offset-4 hover:text-ink hover:underline"
                >
                  Clear
                </button>
              )}
            </div>
            <div className="flex flex-wrap gap-2">
              {PROJECT_LABELS.map((label) => {
                const active = selectedLabels.includes(label);
                return (
                  <button
                    key={label}
                    type="button"
                    onClick={() => toggleLabel(label)}
                    className={`h-11 border px-4 text-sm transition-colors ${
                      active
                        ? "border-ink bg-ink text-primary-foreground"
                        : "border-border bg-background text-ink hover:border-ink"
                    }`}
                  >
                    {label}
                  </button>
                );
              })}
            </div>
            <p className="mt-2 text-xs text-muted-foreground">
              {selectedLabels.length
                ? `Showing ${selectedLabels.join(", ")}`
                : "Showing all project types"}
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-4 mb-12">
          <MoneyStat label="Verified revenue" value={unavailable ? NaN : totals.revenue} />
          <MoneyStat label="Collected incl. tax" value={unavailable ? NaN : totals.paid} />
          <MoneyStat label="Unpaid balance" value={unavailable ? NaN : totals.due} />
          <MoneyStat label="Recorded direct costs" value={unavailable ? NaN : totals.directCosts} />
          <MoneyStat
            label="Revenue less recorded costs (provisional)"
            value={
              unavailable || !rows.some((row) => row.included)
                ? NaN
                : totals.revenue - totals.directCosts
            }
          />
          <MoneyStat
            label="Gross profit (reconciled projects only)"
            value={unavailable || totals.complete === 0 ? NaN : totals.grossProfit}
          />
        </div>

        <p className="mb-4 text-sm text-muted-foreground">
          The provisional remainder does not establish profit until all costs are checked. Gross
          profit before company overhead: {totals.complete} reconciled project(s),{" "}
          {totals.incomplete} with outstanding reviews. Paid and unpaid balances reflect included
          invoice records, not payment dates.
        </p>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mb-12">
          {labelBreakdown.map((item) => (
            <div key={item.label} className="border border-border p-5 bg-bone/25">
              <div className="eyebrow mb-2">{item.label}</div>
              <div className="font-display text-3xl">
                {unavailable || !item.reconciled ? "Incomplete" : formatMoney(item.totalProfit)}
              </div>
              <div className="mt-2 text-xs text-muted-foreground">
                {item.reconciled}/{item.projectCount} reconciled ·{" "}
                {unavailable ? "TBD" : formatMoney(item.revenue)} revenue
              </div>
            </div>
          ))}
        </div>

        <div className="flex flex-wrap items-end justify-between gap-4 mb-4">
          <div>
            <div className="eyebrow mb-1">Project records</div>
            <h2 className="font-display text-3xl">Profitability by project</h2>
            <p className="text-sm text-muted-foreground mt-1">
              Sorted by verified revenue. Expand a row for invoice and expense sources.
            </p>
          </div>
          <label className="flex items-center gap-2 border border-border bg-background px-3 h-11 w-full sm:w-80">
            <Search className="w-4 h-4 text-muted-foreground" />
            <span className="sr-only">Find project, invoice or vendor</span>
            <input
              className="w-full text-sm bg-transparent focus:outline-none"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search project, invoice or vendor…"
            />
          </label>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
          <span className="text-xs text-muted-foreground">
            {rows.length} matching project record(s) · totals reflect filters
          </span>
          <div className="flex gap-2">
            <button
              type="button"
              disabled={unavailable}
              className="text-xs underline disabled:opacity-50"
              onClick={() => setExpanded(rows.map((row) => row.project.id))}
            >
              Expand all
            </button>
            <button type="button" className="text-xs underline" onClick={() => setExpanded([])}>
              Collapse all
            </button>
          </div>
        </div>

        {!unavailable && unassignedInvoices.length > 0 && (
          <p className="mb-4 border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
            {unassignedInvoices.length} invoice/receipt records have no project assignment and are
            not included in project totals.{" "}
            <a href="#unassigned-invoices" className="underline font-medium">
              Review unassigned source records ↓
            </a>
          </p>
        )}
        <div className="mobile-card-scroll border border-border">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-[10px] tracking-[0.15em] uppercase text-muted-foreground border-b border-border bg-bone/30">
                <th className="px-4 py-3 min-w-[260px]">Project</th>
                <th className="px-4 py-3 min-w-[170px]">Label</th>
                <th className="px-4 py-3 text-right">Verified revenue</th>
                <th className="px-4 py-3 text-right">Paid</th>
                <th className="px-4 py-3 text-right">Due</th>
                <th className="px-4 py-3 text-right">Direct costs</th>
                <th className="px-4 py-3 text-right">Provisional remainder</th>
                <th className="px-4 py-3 text-right">Gross profit / margin</th>
                <th className="px-4 py-3 text-center">Review</th>
                <th className="px-4 py-3"></th>
              </tr>
            </thead>
            <tbody>
              {rows.length === 0 && (
                <tr>
                  <td colSpan={10} className="py-20 text-center text-sm text-muted-foreground">
                    No financial data yet. Upload project invoices to start tracking revenue.
                  </td>
                </tr>
              )}
              {rows.map((row) => (
                <Fragment key={row.project.id}>
                  <tr className="border-b border-border">
                    <td className="px-4 py-4">
                      <button
                        className="flex items-center gap-2 text-left font-display text-xl leading-tight hover:underline"
                        type="button"
                        disabled={unavailable}
                        aria-expanded={expanded.includes(row.project.id)}
                        aria-controls={"project-evidence-" + row.project.id}
                        onClick={() => toggleExpanded(row.project.id)}
                      >
                        {expanded.includes(row.project.id) ? (
                          <ChevronDown className="w-4 h-4 shrink-0" />
                        ) : (
                          <ChevronRight className="w-4 h-4 shrink-0" />
                        )}
                        {row.project.name}
                      </button>
                      <div className="text-xs text-muted-foreground mt-1">
                        {row.project.client_name} · {row.project.status}
                      </div>
                    </td>
                    <td className="px-4 py-4 text-sm text-muted-foreground">
                      {row.project.project_label || "Unlabeled"}
                    </td>
                    <td className="px-4 py-4 text-right">
                      {unavailable
                        ? "TBD"
                        : row.included
                          ? formatMoney(row.revenue)
                          : "Not verified"}
                    </td>
                    <td className="px-4 py-4 text-right">
                      {unavailable ? "TBD" : row.included ? formatMoney(row.paid) : "—"}
                    </td>
                    <td className="px-4 py-4 text-right">
                      {unavailable ? "TBD" : row.included ? formatMoney(row.due) : "—"}
                    </td>
                    <td className="px-4 py-4 text-right">
                      {unavailable
                        ? "TBD"
                        : row.state?.direct_costs.some((cost) => inRange(cost.date))
                          ? formatMoney(row.directCosts)
                          : "Not documented"}
                    </td>
                    <td className="px-4 py-4 text-right">
                      {unavailable || !row.included
                        ? "—"
                        : formatMoney(row.revenue - row.directCosts)}
                      {!unavailable && row.included > 0 && !row.complete && (
                        <div className="text-xs text-amber-900">Not final profit</div>
                      )}
                    </td>
                    <td className="px-4 py-4 text-right font-medium text-ink">
                      {unavailable || row.grossProfit === null
                        ? "Incomplete"
                        : formatMoney(row.grossProfit)}
                      {!unavailable && row.margin !== null && (
                        <div className="text-xs text-muted-foreground">
                          {row.margin.toFixed(1)}%
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-4 text-center font-display text-lg">
                      {unavailable ? "TBD" : `${row.included + row.excluded}/${row.invoiceCount}`}
                      <div className="text-xs text-muted-foreground">
                        {row.complete ? `Costs through ${row.checkedThrough}` : "Needs review"}
                      </div>
                    </td>
                    <td className="px-4 py-4 text-right">
                      <Link
                        to="/projects/$id/financials"
                        params={{ id: row.project.id }}
                        className="inline-flex items-center gap-2 text-xs hover:underline"
                      >
                        Project <ArrowRight className="w-3 h-3" />
                      </Link>
                    </td>
                  </tr>
                  {!unavailable && expanded.includes(row.project.id) && (
                    <tr id={"project-evidence-" + row.project.id}>
                      <td colSpan={10} className="px-4 py-5 bg-bone/30 border-b border-border">
                        <ProfitabilityEvidence
                          invoices={row.projectInvoices}
                          state={row.state}
                          inRange={inRange}
                          projectId={row.project.id}
                        />
                      </td>
                    </tr>
                  )}
                </Fragment>
              ))}
            </tbody>
          </table>
        </div>
        {!unavailable && unassignedInvoices.length > 0 && (
          <section id="unassigned-invoices" className="mt-10 border border-border p-5 scroll-mt-6">
            <div className="eyebrow mb-2">Historical / unassigned</div>
            <h2 className="font-display text-3xl">
              Invoices without a project ({unassignedInvoices.length})
            </h2>
            <p className="mt-2 text-sm text-muted-foreground">
              Excluded from project totals. Review the original invoice and receipt sources here
              without changing their assignment.
            </p>
            <details className="mt-4">
              <summary className="cursor-pointer text-sm font-medium">
                Show unassigned invoice sources
              </summary>
              <div className="mt-4">
                <ProfitabilityEvidence invoices={unassignedInvoices} state={null} unassigned />
              </div>
            </details>
            <details className="mt-4 border-t border-border pt-4">
              <summary className="cursor-pointer text-sm font-medium">
                Existing receipt assignment tools
              </summary>
              <div className="mt-3">
                <UnassignedPaidReceipts invoices={unassignedInvoices} projects={projects} />
              </div>
            </details>
          </section>
        )}
      </div>
    </AppShell>
  );
}

function getDateRange(preset: DateRangePreset) {
  if (preset === "all") return null;
  if (preset.startsWith("year-")) {
    const year = Number(preset.slice(5));
    if (Number.isInteger(year))
      return { start: new Date(year, 0, 1), end: endOfDay(new Date(year, 11, 31)) };
  }

  const today = new Date();
  const year = today.getFullYear();
  const end = endOfDay(today);

  if (preset === "ytd") return { start: new Date(year, 0, 1), end };
  if (preset === "q1") return { start: new Date(year, 0, 1), end: endOfDay(new Date(year, 2, 31)) };
  if (preset === "q2") return { start: new Date(year, 3, 1), end: endOfDay(new Date(year, 5, 30)) };
  if (preset === "q3") return { start: new Date(year, 6, 1), end: endOfDay(new Date(year, 8, 30)) };
  if (preset === "q4")
    return { start: new Date(year, 9, 1), end: endOfDay(new Date(year, 11, 31)) };

  const days = preset === "last30" ? 30 : preset === "last60" ? 60 : 90;
  const start = new Date(today);
  start.setDate(today.getDate() - days);
  return { start: startOfDay(start), end };
}

function isInDateRange(value: string | null | undefined, range: ReturnType<typeof getDateRange>) {
  if (!range) return true;
  if (!value) return false;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return false;
  return date >= range.start && date <= range.end;
}

function startOfDay(date: Date) {
  const next = new Date(date);
  next.setHours(0, 0, 0, 0);
  return next;
}

function endOfDay(date: Date) {
  const next = new Date(date);
  next.setHours(23, 59, 59, 999);
  return next;
}

function MoneyStat({ label, value }: { label: string; value: number }) {
  return (
    <div className="border border-border p-5">
      <div className="eyebrow mb-2">{label}</div>
      <div className="font-display text-3xl">{formatMoney(value)}</div>
    </div>
  );
}
