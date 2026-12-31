import type { FinancialInvoice, Project } from "./db";
import {
  calculateProjectProfitability,
  currentInvoiceReview,
  DIRECT_COST_CATEGORIES,
  invoiceDate,
  profitabilityInvoiceEvidence,
  type DirectCost,
  type DirectCostCategory,
  type ProfitabilityInput,
  type ProjectProfitability,
} from "./projectProfitability";
import { stripePaidReceipt } from "./stripePaidReceipts";

export type ReportingEntryType =
  "receipt_mapping" | "project_group" | "direct_cost" | "overhead" | "invoice_review" | "flag";

export type ReportingEntry = {
  report_year: number;
  entry_key: string;
  entry_type: ReportingEntryType;
  project_id: string | null;
  report_group: string | null;
  amount: number | null;
  source: string;
  details: Record<string, unknown>;
  created_at: string;
  updated_at: string;
};

type ReportProject = Pick<Project, "id" | "name" | "client_name">;
type WorkingGroup = {
  key: string;
  name: string;
  projects: ReportProject[];
  entries: ReportingEntry[];
  invoices: FinancialInvoice[];
  state: ProfitabilityInput;
  issues: string[];
};

export const annualLaborKey = (year: number) => "company-labor-" + year;
const round = (value: number) => Math.round((value + Number.EPSILON) * 100) / 100;
const amount = (value: unknown): number | null => {
  const numeric =
    typeof value === "string" && /^\d+(?:\.\d+)?$/.test(value) ? Number(value) : value;
  return typeof numeric === "number" && Number.isFinite(numeric) && numeric >= 0 ? numeric : null;
};
const text = (value: unknown): string => (typeof value === "string" ? value.trim() : "");
const normalized = (value: string): string => value.trim().toLowerCase();
const groupKey = (name: string) => "group:" + normalized(name);
const sum = <T>(items: T[], value: (item: T) => number) =>
  round(items.reduce((total, item) => total + value(item), 0));

function receiptIntentIds(invoice: FinancialInvoice) {
  const ids = new Set(
    (invoice.payments ?? [])
      .filter((p) => p.status === "paid")
      .map((payment) => payment.stripe_payment_intent_id)
      .filter((id): id is string => !!id),
  );
  const receipt = stripePaidReceipt(invoice);
  if (receipt) ids.add(receipt.paymentIntentId);
  return Array.from(ids);
}

function costFromEntry(entry: ReportingEntry): DirectCost | null {
  const details = entry.details ?? {};
  const category = text(details.category);
  const date = text(details.date);
  const vendor = text(details.vendor);
  const reference = [text(details.reference), text(details.notes), entry.source]
    .filter(Boolean)
    .join(" · ");
  const id = text(details.id) || entry.entry_key;
  if (
    amount(entry.amount) === null ||
    !/^\d{4}-\d{2}-\d{2}$/.test(date) ||
    !vendor ||
    !reference ||
    !DIRECT_COST_CATEGORIES.includes(category as DirectCostCategory)
  )
    return null;
  return {
    id,
    date,
    vendor,
    reference,
    category: category as DirectCostCategory,
    amount: entry.amount!,
  };
}

/**
 * Annual management reconciliation only. Original source records are immutable.
 * Never presume gross paid cash is ex-tax revenue, and do not count a receipt
 * again when it is already covered by a reviewed invoice.
 */
export function buildAnnualReporting(
  year: number,
  projects: ReportProject[],
  invoices: FinancialInvoice[],
  baseReviews: ProjectProfitability[],
  rawEntries: ReportingEntry[],
) {
  const inYear = (date: string) => date.slice(0, 4) === String(year);
  const entries = rawEntries
    .filter((entry) => entry.report_year === year)
    .map((entry) => ({
      ...entry,
      amount: amount(entry.amount),
      details: entry.details ?? {},
    }));
  const scopedInvoices = invoices.filter((invoice) => inYear(invoiceDate(invoice)));
  const grouping = new Map(
    entries
      .filter(
        (entry) => entry.entry_type === "project_group" && entry.project_id && entry.report_group,
      )
      .map((entry) => [entry.project_id!, entry.report_group!]),
  );
  const groups = new Map<string, WorkingGroup>();
  const projectToGroup = new Map<string, WorkingGroup>();
  const warnings: string[] = [];
  function getGroup(key: string, name: string) {
    let group = groups.get(key);
    if (!group) {
      group = {
        key,
        name,
        projects: [],
        entries: [],
        invoices: [],
        state: { invoice_reviews: {}, direct_costs: [], costs_reviewed_through: null },
        issues: [],
      };
      groups.set(key, group);
    }
    return group;
  }
  for (const project of projects) {
    const label = grouping.get(project.id);
    const group = getGroup(
      label ? groupKey(label) : "project:" + project.id,
      label ?? project.name,
    );
    group.projects.push(project);
    projectToGroup.set(project.id, group);
  }
  function entryGroup(entry: ReportingEntry): WorkingGroup | null {
    if (entry.project_id) {
      const projectGroup = projectToGroup.get(entry.project_id);
      if (!projectGroup) {
        warnings.push(entry.entry_key + ": source project is not available.");
        return null;
      }
      if (
        entry.report_group &&
        grouping.has(entry.project_id) &&
        normalized(entry.report_group) !== normalized(projectGroup.name)
      ) {
        warnings.push(entry.entry_key + ": stored label differs; verified project group used.");
      }
      return projectGroup;
    }
    if (entry.report_group) {
      // Do not infer a project association from an incidental name match.
      // A group linked to source projects must have explicit grouping records.
      return getGroup(groupKey(entry.report_group), entry.report_group);
    }
    return null;
  }

  const baseByProject = new Map(baseReviews.map((review) => [review.project_id, review]));
  const invoiceGroup = new Map<string, WorkingGroup>();
  for (const invoice of scopedInvoices) {
    if (invoice.project_id && projectToGroup.has(invoice.project_id)) {
      const group = projectToGroup.get(invoice.project_id)!;
      group.invoices.push(invoice);
      invoiceGroup.set(invoice.id, group);
    }
  }
  // A supplemental invoice review may explicitly map an original unassigned
  // invoice to a report group. It never writes its project_id.
  const annualInvoiceById = new Map(scopedInvoices.map((invoice) => [invoice.id, invoice]));
  const allFlagEntries: ReportingEntry[] = [];
  for (const entry of entries) {
    if (entry.entry_type === "overhead") continue;
    if (entry.entry_type === "flag") allFlagEntries.push(entry);
    const group = entryGroup(entry);
    if (!group) {
      if (entry.entry_type !== "flag")
        warnings.push(entry.entry_key + ": not assigned to a reporting group.");
      continue;
    }
    group.entries.push(entry);
    if (entry.entry_type === "invoice_review") {
      const id = text(entry.details.invoice_id);
      const invoice = annualInvoiceById.get(id);
      if (!invoice || (invoiceGroup.has(id) && invoiceGroup.get(id) !== group)) {
        group.issues.push(
          entry.entry_key + ": invoice source is missing or belongs to another group.",
        );
        continue;
      }
      if (!invoiceGroup.has(id)) {
        invoiceGroup.set(id, group);
        group.invoices.push(invoice);
      }
    }
  }

  const costIds = new Set<string>();
  const costReferences = new Set<string>();
  const rememberCost = (cost: DirectCost, group: WorkingGroup) => {
    const reference = normalized(cost.reference);
    if ((cost.id && costIds.has(cost.id)) || (reference && costReferences.has(reference))) {
      group.issues.push("Duplicate expense source held: " + cost.id);
      return;
    }
    if (cost.id) costIds.add(cost.id);
    if (reference) costReferences.add(reference);
    group.state.direct_costs.push(cost);
  };

  // First populate all existing source expenses; supplemental expenses may not
  // take precedence over an already-recorded invoice or receipt.
  for (const group of groups.values()) {
    for (const project of group.projects) {
      const base = baseByProject.get(project.id);
      if (!base) continue;
      Object.assign(group.state.invoice_reviews, base.invoice_reviews);
      for (const cost of base.direct_costs.filter((cost) => inYear(cost.date)))
        rememberCost(cost, group);
    }
    const relevantProjects = group.projects.filter((project) => {
      const base = baseByProject.get(project.id);
      return (
        group.invoices.some((invoice) => invoice.project_id === project.id) ||
        base?.direct_costs.some((cost) => inYear(cost.date))
      );
    });
    const checkpoints = relevantProjects.map(
      (project) => baseByProject.get(project.id)?.costs_reviewed_through,
    );
    group.state.costs_reviewed_through =
      checkpoints.length && checkpoints.every(Boolean) ? (checkpoints as string[]).sort()[0] : null;
  }
  for (const group of groups.values()) {
    for (const entry of group.entries) {
      if (entry.entry_type === "direct_cost") {
        const cost = costFromEntry(entry);
        if (!cost || !inYear(cost.date)) {
          group.issues.push(
            entry.entry_key + ": expense is missing its actual date, category, source or amount.",
          );
          continue;
        }
        // Agent-supplied reference is the normalized original reference, if present.
        const originalReference = normalized(text(entry.details.reference));
        if (originalReference && costReferences.has(originalReference)) {
          group.issues.push("Duplicate expense source held: " + entry.entry_key);
          continue;
        }
        rememberCost(cost, group);
        group.state.costs_reviewed_through = null;
      }
      if (entry.entry_type === "invoice_review") {
        const invoice = annualInvoiceById.get(text(entry.details.invoice_id));
        const disposition = entry.details.disposition;
        const ledgerTotal = amount(entry.details.ledger_total);
        if (
          !invoice ||
          invoiceGroup.get(invoice.id) !== group ||
          ledgerTotal === null ||
          (disposition !== "include" && disposition !== "exclude")
        )
          continue;
        const review = currentInvoiceReview(invoice, {
          disposition,
          ledgerTotal,
          revenue: disposition === "exclude" ? null : amount(entry.details.recognized_revenue),
          source: entry.source,
        });
        if (!review) {
          group.issues.push(
            entry.entry_key + ": review does not match the current original invoice.",
          );
          continue;
        }
        group.state.invoice_reviews[invoice.id] = review;
        group.state.costs_reviewed_through = null;
      }
    }
  }

  // Stripe fees are actual costs only when a verified mapping includes the fee,
  // transaction identity, and payment date. The fee is not a second revenue item.
  const allFees = new Set<string>();
  for (const group of groups.values()) {
    for (const cost of group.state.direct_costs.filter(
      (cost) => cost.category === "Payment processing",
    )) {
      if (cost.id) allFees.add(cost.id);
      for (const id of cost.reference.match(/\b(?:pi|txn)_[A-Za-z0-9]+\b/g) ?? []) allFees.add(id);
    }
  }
  for (const group of groups.values()) {
    for (const entry of group.entries.filter((entry) => entry.entry_type === "receipt_mapping")) {
      const fee = amount(entry.details.fee);
      const intent = text(entry.details.payment_intent_id);
      const transaction = text(entry.details.balance_transaction_id);
      const date = text(entry.details.date);
      if (!fee || (!intent && !transaction) || !/^\d{4}-\d{2}-\d{2}$/.test(date) || !inYear(date))
        continue;
      if ((intent && allFees.has(intent)) || (transaction && allFees.has(transaction))) continue;
      const id = transaction || "stripe-fee-" + intent;
      const reference = [
        transaction,
        intent,
        "Verified Stripe balance transaction fee",
        entry.source,
      ]
        .filter(Boolean)
        .join(" · ");
      rememberCost(
        { id, date, vendor: "Stripe", category: "Payment processing", amount: fee, reference },
        group,
      );
      if (intent) allFees.add(intent);
      if (transaction) allFees.add(transaction);
      group.state.costs_reviewed_through = null;
    }
  }

  // An intent shared by more than one reviewed invoice across distinct groups
  // is not safe to allocate arbitrarily. Hold both rows in the report only.
  const intentOwners = new Map<string, Array<{ group: WorkingGroup; invoice: FinancialInvoice }>>();
  for (const group of groups.values()) {
    for (const row of profitabilityInvoiceEvidence(group.invoices, group.state, inYear)) {
      if (row.status !== "included") continue;
      for (const id of receiptIntentIds(row.invoice)) {
        const owners = intentOwners.get(id) ?? [];
        owners.push({ group, invoice: row.invoice });
        intentOwners.set(id, owners);
      }
    }
  }
  for (const [id, owners] of intentOwners) {
    if (new Set(owners.map((owner) => owner.group.key)).size <= 1) continue;
    for (const { group, invoice } of owners) {
      delete group.state.invoice_reviews[invoice.id];
      group.issues.push("Overlapping Stripe payment held for review: " + id);
    }
  }

  const includedInvoices = new Set<string>();
  const representedIntents = new Set<string>();
  for (const group of groups.values()) {
    for (const row of profitabilityInvoiceEvidence(group.invoices, group.state, inYear)) {
      if (row.status !== "included") continue;
      includedInvoices.add(row.invoice.id);
      receiptIntentIds(row.invoice).forEach((id) => representedIntents.add(id));
    }
  }
  const allMappedIntentIds = new Set<string>();
  const mappedInvoiceIds = new Set<string>();
  const reportingRows = [];
  for (const group of groups.values()) {
    const result = calculateProjectProfitability(group.invoices, group.state, inYear);
    let mappedReceipts = 0;
    let mappedStripeReceipts = 0;
    let mappedOtherReceipts = 0;
    let incrementalRevenue = 0;
    const receipts: Array<{
      entry: ReportingEntry;
      represented: boolean;
      includedRevenue: number | null;
    }> = [];
    for (const entry of group.entries.filter((entry) => entry.entry_type === "receipt_mapping")) {
      const gross = amount(entry.amount);
      const id = text(entry.details.payment_intent_id);
      const invoiceId = text(entry.details.invoice_id);
      if (
        gross === null ||
        (id && allMappedIntentIds.has(id)) ||
        (!id && invoiceId && mappedInvoiceIds.has(invoiceId))
      ) {
        group.issues.push(entry.entry_key + ": duplicate or invalid receipt mapping.");
        continue;
      }
      if (id) allMappedIntentIds.add(id);
      if (invoiceId) mappedInvoiceIds.add(invoiceId);

      const represented = !!(
        (id && representedIntents.has(id)) ||
        (invoiceId && includedInvoices.has(invoiceId))
      );
      let includedRevenue: number | null = null;
      if (!represented) {
        mappedReceipts += gross;
        if (id) mappedStripeReceipts += gross;
        else mappedOtherReceipts += gross;
        const preTax = amount(entry.details.recognized_revenue);
        // An approved invoice fee can be partly settled by a documented client
        // credit. Treat that credit as settlement only, never as new cash.
        const appliedCredit =
          entry.details.credit_applied_verified === true
            ? (amount(entry.details.credit_applied) ?? 0)
            : 0;
        // The full receipt amount is not automatically revenue. Incremental
        // recognition has to be expressly verified and free of known overlap.
        if (
          entry.details.revenue_treatment === "incremental" &&
          preTax !== null &&
          preTax <= round(gross + appliedCredit) &&
          (id ||
            invoiceId ||
            (text(entry.details.payment_method) &&
              /^\d{4}-\d{2}-\d{2}$/.test(text(entry.details.date)) &&
              inYear(text(entry.details.date)) &&
              entry.source.trim() &&
              entry.entry_key)) &&
          !(id && (intentOwners.get(id)?.length ?? 0) > 1)
        ) {
          includedRevenue = preTax;
          incrementalRevenue += preTax;
        }
      }
      receipts.push({ entry, represented, includedRevenue });
    }
    const revenue = round(result.revenue + incrementalRevenue);
    const incomplete =
      !result.complete ||
      group.issues.length > 0 ||
      group.entries.some((entry) => entry.entry_type === "flag") ||
      receipts.some((receipt) => !receipt.represented) ||
      group.projects.length === 0;
    if (
      group.invoices.length ||
      group.state.direct_costs.length ||
      receipts.length ||
      group.issues.length ||
      group.entries.some((entry) => entry.entry_type !== "project_group")
    ) {
      reportingRows.push({
        ...group,
        ...result,
        receipts,
        mappedReceipts: round(mappedReceipts),
        mappedStripeReceipts: round(mappedStripeReceipts),
        mappedOtherReceipts: round(mappedOtherReceipts),
        incrementalRevenue: round(incrementalRevenue),
        revenue,
        complete: !incomplete,
        grossProfit: !incomplete ? round(revenue - result.directCosts) : null,
        margin:
          !incomplete && revenue > 0 ? ((revenue - result.directCosts) * 100) / revenue : null,
      });
    }
  }
  reportingRows.sort(
    (a, b) =>
      b.revenue - a.revenue || b.mappedReceipts - a.mappedReceipts || a.name.localeCompare(b.name),
  );
  const overhead = entries.filter(
    (entry) => entry.entry_type === "overhead" && amount(entry.amount) !== null,
  );
  const labor = overhead.find((entry) => entry.entry_key === annualLaborKey(year)) ?? null;
  const knownOverhead = sum(overhead, (entry) => entry.amount!);
  const unresolvedUnassigned = scopedInvoices.filter(
    (invoice) =>
      !invoice.project_id &&
      !invoiceGroup.has(invoice.id) &&
      !mappedInvoiceIds.has(invoice.id) &&
      !allMappedIntentIds.has(stripePaidReceipt(invoice)?.paymentIntentId ?? ""),
  );
  const totals = {
    revenue: sum(reportingRows, (row) => row.revenue),
    paid: sum(reportingRows, (row) => row.paid),
    due: sum(reportingRows, (row) => row.due),
    costs: sum(reportingRows, (row) => row.directCosts),
    mappedReceipts: sum(reportingRows, (row) => row.mappedReceipts),
    mappedStripeReceipts: sum(reportingRows, (row) => row.mappedStripeReceipts),
    mappedOtherReceipts: sum(reportingRows, (row) => row.mappedOtherReceipts),
    incrementalRevenue: sum(reportingRows, (row) => row.incrementalRevenue),
    knownOverhead,
    grossProfit: null as number | null,
  };
  const complete =
    reportingRows.length > 0 &&
    reportingRows.every((row) => row.complete) &&
    !allFlagEntries.length &&
    !warnings.length &&
    !unresolvedUnassigned.length;
  totals.grossProfit = complete ? round(totals.revenue - totals.costs) : null;
  // Until the *whole* annual expense coverage is explicitly established, do not
  // label the provisional remainder after known overhead as net profit.
  const overheadComplete =
    !!labor &&
    labor.details.complete === true &&
    overhead.some((entry) => entry.details.total_overhead_complete === true) &&
    overhead.every((entry) => entry.details.complete === true);
  return {
    rows: reportingRows,
    totals,
    overhead,
    labor,
    complete,
    overheadComplete,
    netProfit:
      complete && overheadComplete ? round(totals.revenue - totals.costs - knownOverhead) : null,
    flags: allFlagEntries,
    warnings,
    unresolvedUnassigned,
    mappedCount: reportingRows.reduce((n, row) => n + row.receipts.length, 0),
  };
}
