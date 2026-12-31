# Annual financial reconciliation

The annual view at /financials reads project invoices and private profitability reviews, plus independent evidence in `financial_reporting_entries`. It is a management report, not a substitute for QuickBooks, bank statements, tax reporting, or final accounting. The original Studio ledger view remains below it. No source invoice, payment or project is relinked, merged, overwritten or deleted.

Select the report year above the annual section. Verified groups combine original projects for reporting; a group without a verified Studio project remains historical/report-only. Source invoices and costs are shown together; mapped historical receipts preserve their own gross amounts and sources. Gross cash is not automatically recognized pre-tax revenue. Only a verified no-overlap incremental pre-tax amount can add to reviewed invoice revenue. Existing reviewed invoice/receipt payment intents cannot add revenue twice. Additional actual project expenses, vendor credits, and verified Stripe balance transaction fees are counted once by source identity, never by estimated retail or order totals. Unknown expenses and uncertainty keep gross and net profit incomplete.

## Additive reporting entries

One row per verified source, keyed by (report_year, entry_key). No client/contractor/anonymous access; RLS checks the same active Ken/Katie profile as project profitability. The new table grants no DELETE. Use source-backed rows and stable keys. Existing source records are not changed.

- project_group: actual project_id, shared report_group, null amount.
- receipt_mapping: project_id or report_group; amount is verified gross collected. Details date, payment_intent_id, balance_transaction_id, fee (actual Stripe fee), or payment_method and stable source key for non-Stripe. invoice_id when known. recognized_revenue only when pre-tax/approved scope is proved; revenue_treatment incremental only if distinct and unrepresented. credit_applied may cover documented noncash client-credit settlement; it never increases gross receipts.
- direct_cost: amount actual incurred, details date/vendor/category/reference/id, exact project/group, source. Vendor credit subtracts from costs.
- invoice_review: details invoice_id/disposition/recognized_revenue/ledger_total, matching current source ledger. No source reassignment; review applies only to annual reporting.
- overhead: actual company-wide cost, no project/group. Annual internal labor uses company-labor-YEAR. Coverage remains incomplete until the full year is verified. Other overhead records are also separate.
- flag: unresolved issue; never auto-included as income or expense.

Never assume an invoice or vendor bill not found is zero. Net profit is withheld until every group and company expense category is complete. No time tracking or project-level payroll allocation is required.

## Expense category split

`financial_cost_classifications` contains separate source-backed allocations keyed by report year and stable existing cost ID. Furniture & furnishings and construction materials & fixtures are shown independently, alongside outsourced design, freight/receiving/installation, payment processing and other/unclassified. Existing explicit logistics, payment processing, and outsourced-design categories map directly; ambiguous merchandise is never guessed from a supplier name. A mixed invoice may have details.allocations containing signed net amounts by allowed bucket; the allocation must exactly equal the original documented net source amount in cents. Invalid/incomplete splits are flagged and held entirely in other/unclassified. The sum of classified expenses always equals the original documented direct expenses. Credits reduce the appropriate bucket if verified. Company-wide internal payroll remains overhead, not allocated across projects.
