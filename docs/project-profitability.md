# Project profitability (internal)

The Financials overview shows each project's verified pre-tax invoice revenue, payments, outstanding invoice balance, recorded actual direct costs, and gross profit/margin when reconciliation is complete. Project Financials has a source-backed reconciliation editor. Procurement selection margin remains an estimate and is never added to invoice revenue.

## Definitions

- Revenue: explicitly included approved/sent contract/invoice or standalone receipt, net of client adjustments and excluding sales tax. This is invoiced/contracted revenue rather than cash or a GAAP revenue-recognition schedule.
- Paid and unpaid balances: ledger net paid and adjusted balance (including tax) of included invoice records; not bank deposits or past-due amounts. Date filters select by invoice date, not payment date.
- Actual direct costs: source-backed project expense entries, including products, outsourced design, direct labor, freight, storage/receiving, install, payment processing and other direct expenses. Vendor credits reduce expenses. Use invoice/receipt/PO + unique line reference; never count an estimate and the actual receipt twice.
- Gross profit = verified ex-tax revenue minus direct costs, **before general overhead**. Display only after all project invoice records in scope are classified and actual costs are checked through the newest selected invoice/cost date. Missing/stale reviews, duplicate confirmed Stripe intent IDs and invalid cost data block profit. Figures are as of the last cost reconciliation, not a prediction of final project profit.

## Migration and rollout

Apply the additive `20261229180000_project_profitability.sql` migration only after authorization. Existing invoice tables, client access, price, payment and QuickBooks behavior are unchanged. The new table holds a per-project invoice review/source and actual-cost register with optimistic revision checking. RLS matches existing internal invoice-cost restrictions to active Ken/Katie profiles. No anonymous/client privileges. Insert and update only; no public access. Never seed guessed costs or classify ambiguous receipts. Apply migration first, then deploy the code; test with owner access and an external client/contractor account to verify financial data are inaccessible.

## Initial backfill

The existing database scan found 113 total invoice records including 37 unassigned; projects contain historical copies and duplicated paid receipts. Studio's old profit calculation added procurement estimates to invoice revenue. Reconciliation needs to:
1. Match current final sent invoices and payment receipts to exact project and scope. Resolve current invoice vs superseded copies and paid receipt double count. Retain old records; exclude from profit instead of deleting. Unassigned invoices with unknown project must remain flagged.
2. Verify tax split and actual adjustments (including Sixth & Horizon's Dec.28 courtesy adjustment).
3. Pull actual vendor bills, Blue Sky invoices, freight/receiving, installation, credits and labor entries, and record unique receipt references. Keep unreconciled projects incomplete rather than treating missing receipts as zero.
4. Review each project's costs through the verified date. Update only reconciled actuals as new source documents arrive, and reopen if newer costs appear or the included invoice changes.
