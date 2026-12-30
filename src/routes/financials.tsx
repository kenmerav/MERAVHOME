import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { ArrowRight } from "lucide-react";
import { useMemo, useState } from "react";
import { AppShell } from "@/components/AppShell";
import { db, PROJECT_LABELS, type ProjectLabel } from "@/lib/db";
import { supabase } from "@/integrations/supabase/client";
import { canViewFinancials } from "@/lib/permissions";
import { formatMoney } from "@/lib/money";
import { calculateProjectProfitability } from "@/lib/projectProfitability";
import { listProfitability, listProfitabilityInvoices } from "@/lib/projectProfitabilityDb";
import { UnassignedPaidReceipts } from "@/components/UnassignedPaidReceipts";

export const Route = createFileRoute("/financials")({
  head: () => ({ meta: [{ title: "Financials — MERAV Studio" }] }),
  component: FinancialsOverviewPage,
});

type DateRangePreset = "all" | "ytd" | "q1" | "q2" | "q3" | "q4" | "last30" | "last60" | "last90";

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
  const { data: projects = [] } = useQuery({
    queryKey: ["projects"],
    queryFn: async () => (await db.listProjects()) ?? [],
    enabled: allowed,
  });
  const { data: invoices = [], isPending: invoicesPending, isError: invoicesError } = useQuery({
    queryKey: ["financialInvoices", "all", "profitability"],
    queryFn: () => listProfitabilityInvoices(),
    enabled: allowed,
  });
  const { data: reviews = [], isPending: reviewsPending, isError: reviewsError } = useQuery({
    queryKey: ["projectProfitability", "all"],
    queryFn: listProfitability,
    enabled: allowed,
  });
  const selectedRange = useMemo(() => getDateRange(dateRange), [dateRange]);
  const unavailable = invoicesPending || invoicesError || reviewsPending || reviewsError;
  const rows = useMemo(() => {
    const filteredProjects = selectedLabels.length
      ? projects.filter(project => project.project_label && selectedLabels.includes(project.project_label))
      : projects;
    return filteredProjects.map(project => {
      const state = reviews.find(r=>r.project_id===project.id)??null;
      const result=calculateProjectProfitability(invoices.filter(i=>i.project_id===project.id),state,
        date=>isInDateRange(date+"T12:00:00",selectedRange));
      return {project, ...result};
    }).sort((a,b) => (b.grossProfit??-Infinity)-(a.grossProfit??-Infinity)||a.project.name.localeCompare(b.project.name));
  }, [projects, selectedLabels, reviews, invoices, selectedRange]);
  const totals = useMemo(() => rows.reduce((sum,row)=>({
    revenue:sum.revenue+row.revenue,paid:sum.paid+row.paid,due:sum.due+row.due,
    directCosts:sum.directCosts+row.directCosts,
    grossProfit:sum.grossProfit+(row.grossProfit??0),
    complete:sum.complete+(row.complete?1:0),
    incomplete:sum.incomplete+(!row.complete&&(row.invoiceCount>0||row.directCosts!==0)?1:0),
  }),{revenue:0,paid:0,due:0,directCosts:0,grossProfit:0,complete:0,incomplete:0}),[rows]);
  const labelBreakdown = useMemo(() => {
    const activeLabels=selectedLabels.length?selectedLabels:PROJECT_LABELS;
    return activeLabels.map(label=>{
      const labelRows=rows.filter(row=>row.project.project_label===label);
      return {label,projectCount:labelRows.length,revenue:labelRows.reduce((sum,row)=>sum+row.revenue,0),
        reconciled:labelRows.filter(row=>row.complete).length,
        totalProfit:labelRows.reduce((sum,row)=>sum+(row.grossProfit??0),0)};
    });
  },[rows,selectedLabels]);

  const toggleLabel = (label: ProjectLabel) => {
    setSelectedLabels((current) =>
      current.includes(label) ? current.filter((item) => item !== label) : [...current, label],
    );
  };

  if (loadingProfile) {
    return <AppShell><div className="p-16 text-muted-foreground">Checking access...</div></AppShell>;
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
            Project-level reconciled invoice revenue and actual direct costs. Drafts and superseded invoices are excluded only after review; missing expenses never count as zero.
          </p>
          {unavailable && <p role="status" className="mt-3 text-amber-800">{invoicesError || reviewsError ? "Financial reconciliation could not be loaded. No profit figures are available." : "Loading reconciliation data…"}</p>}
        </div>

        <div className="mb-8 grid gap-4 lg:grid-cols-[260px_1fr]">
          <div>
            <label className="eyebrow mb-2 block" htmlFor="financial-date-range">Invoice / cost dates</label>
            <select
              id="financial-date-range"
              value={dateRange}
              onChange={(event) => setDateRange(event.target.value as DateRangePreset)}
              className="h-11 w-full border border-border bg-background px-3 text-sm focus:outline-none focus:ring-1 focus:ring-ink"
            >
              {DATE_RANGE_OPTIONS.map((option) => (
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
                      active ? "border-ink bg-ink text-primary-foreground" : "border-border bg-background text-ink hover:border-ink"
                    }`}
                  >
                    {label}
                  </button>
                );
              })}
            </div>
            <p className="mt-2 text-xs text-muted-foreground">
              {selectedLabels.length ? `Showing ${selectedLabels.join(", ")}` : "Showing all project types"}
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4 mb-12">
          <MoneyStat label="Verified revenue" value={unavailable?NaN:totals.revenue} />
          <MoneyStat label="Collected incl. tax" value={unavailable?NaN:totals.paid} />
          <MoneyStat label="Unpaid balance" value={unavailable?NaN:totals.due} />
          <MoneyStat label="Recorded direct costs" value={unavailable?NaN:totals.directCosts} />
          <MoneyStat label="Reconciled gross profit" value={unavailable||totals.complete===0?NaN:totals.grossProfit} />
        </div>

        <p className="mb-4 text-sm text-muted-foreground">Gross profit before company overhead: {totals.complete} reconciled project(s), {totals.incomplete} with outstanding reviews. Paid and unpaid balances reflect included invoice records, not payment dates.</p>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mb-12">
          {labelBreakdown.map((item) => (
            <div key={item.label} className="border border-border p-5 bg-bone/25">
              <div className="eyebrow mb-2">{item.label}</div>
              <div className="font-display text-3xl">{unavailable||!item.reconciled?"Incomplete":formatMoney(item.totalProfit)}</div>
              <div className="mt-2 text-xs text-muted-foreground">
                {item.reconciled}/{item.projectCount} reconciled · {unavailable?"TBD":formatMoney(item.revenue)} revenue
              </div>
            </div>
          ))}
        </div>

        {!unavailable && invoices.some(invoice=>!invoice.project_id) && <p className="mb-5 border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">{invoices.filter(invoice=>!invoice.project_id).length} invoice or receipt records are not assigned to projects and are excluded from these results. Assign and reconcile them against the correct project before relying on aggregate profit.</p>}
        <UnassignedPaidReceipts invoices={invoices} projects={projects} />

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
                <th className="px-4 py-3 text-right">Gross profit / margin</th>
                <th className="px-4 py-3 text-center">Review</th>
                <th className="px-4 py-3"></th>
              </tr>
            </thead>
            <tbody>
              {rows.length === 0 && (
                <tr>
                  <td colSpan={9} className="py-20 text-center text-sm text-muted-foreground">
                    No financial data yet. Upload project invoices to start tracking revenue.
                  </td>
                </tr>
              )}
              {rows.map((row) => (
                <tr key={row.project.id} className="border-b border-border">
                  <td className="px-4 py-4">
                    <div className="font-display text-xl leading-tight">{row.project.name}</div>
                    <div className="text-xs text-muted-foreground mt-1">
                      {row.project.client_name} · {row.project.status}
                    </div>
                  </td>
                  <td className="px-4 py-4 text-sm text-muted-foreground">{row.project.project_label || "Unlabeled"}</td>
                  <td className="px-4 py-4 text-right">{unavailable?"TBD":formatMoney(row.revenue)}</td>
                  <td className="px-4 py-4 text-right">{unavailable?"TBD":formatMoney(row.paid)}</td>
                  <td className="px-4 py-4 text-right">{unavailable?"TBD":formatMoney(row.due)}</td>
                  <td className="px-4 py-4 text-right">{unavailable?"TBD":formatMoney(row.directCosts)}</td>
                  <td className="px-4 py-4 text-right font-medium text-ink">{unavailable||row.grossProfit===null?"Incomplete":formatMoney(row.grossProfit)}{!unavailable&&row.margin!==null&&<div className="text-xs text-muted-foreground">{row.margin.toFixed(1)}%</div>}</td>
                  <td className="px-4 py-4 text-center font-display text-lg">{unavailable?"TBD":`${row.included+row.excluded}/${row.invoiceCount}`}<div className="text-xs text-muted-foreground">{row.complete?`Costs through ${row.checkedThrough}`:"Needs review"}</div></td>
                  <td className="px-4 py-4 text-right">
                    <Link to="/projects/$id/financials" params={{ id: row.project.id }} className="inline-flex items-center gap-2 text-xs hover:underline">
                      Open <ArrowRight className="w-3 h-3" />
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </AppShell>
  );
}

function getDateRange(preset: DateRangePreset) {
  if (preset === "all") return null;

  const today = new Date();
  const year = today.getFullYear();
  const end = endOfDay(today);

  if (preset === "ytd") return { start: new Date(year, 0, 1), end };
  if (preset === "q1") return { start: new Date(year, 0, 1), end: endOfDay(new Date(year, 2, 31)) };
  if (preset === "q2") return { start: new Date(year, 3, 1), end: endOfDay(new Date(year, 5, 30)) };
  if (preset === "q3") return { start: new Date(year, 6, 1), end: endOfDay(new Date(year, 8, 30)) };
  if (preset === "q4") return { start: new Date(year, 9, 1), end: endOfDay(new Date(year, 11, 31)) };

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
