-- Optional project-selection subtotal from a retailer quote, before tax and shipping.
-- NULL preserves all existing pricing behavior; no backfill or permission changes.
SET LOCAL lock_timeout = '5s';
ALTER TABLE public.procurement_item_availability
  ADD COLUMN quoted_line_total numeric(12, 2)
    CHECK (quoted_line_total >= 0 AND quoted_line_total < 10000000000);
COMMENT ON COLUMN public.procurement_item_availability.quoted_line_total IS
  'Client product subtotal for this selection only; not multiplied by material quantity.';
NOTIFY pgrst, 'reload schema';
