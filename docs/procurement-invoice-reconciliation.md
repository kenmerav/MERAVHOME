# Product invoice reconciliation

Before creating or revising a product invoice (including any administrative import or direct data repair):

1. Add or update the exact product and project/room material selection in Studio first. Confirm it appears in Procurement. Preserve the existing selection if it is historical or an alternative.
2. Select the stable material ID (or real legacy Procurement source ID) and its matching product ID for each invoiced item. Never create invoice-only synthetic source IDs, guess a match by product name, or reuse one source for separate lines. Shipping, tax and genuine fees are not products.
3. Compare the proposed invoice against the approved previous invoice, checking selected item count, product/variant, quantity, pricing and all adjustments. Do not change unrelated rows, paid invoices, or order/receiving statuses.
4. Reopen the saved invoice filter in Procurement and reconcile every selected product before releasing the PDF/payment link or reporting the invoice ready. If any row is missing, resolve it explicitly instead of silently skipping it.
5. For a paid historical invoice with a verified exact missing selection, reconcile only the identifiers needed for tracking; preserve the issued PDF, financial amounts, quantities and payment/ledger history. Never assume a product was ordered or received from an invoice alone.

New invoices use stable material IDs; the invoice filter resolves older legacy tracking IDs and material IDs to the same exact product. A first price or status edit must not cause an invoiced item to disappear. Studio's product invoice editor and persistence validation guard against mismatched or absent product links; the Procurement invoice view reports historical mismatches. Administrative direct database edits bypass the application checks, so the same reconciliation must be performed explicitly.
