-- Store total-mode inputs on the existing restricted procurement record.
-- Existing fixed totals and all existing catalog prices are unchanged.
SET LOCAL lock_timeout = '5s';
ALTER TABLE public.procurement_item_availability
  ADD COLUMN quoted_line_pricing jsonb
    CHECK (quoted_line_pricing IS NULL OR jsonb_typeof(quoted_line_pricing) = 'object');
COMMENT ON COLUMN public.procurement_item_availability.quoted_line_pricing IS
  'Retail, cost, shipping and markup for a fixed subtotal; all monetary inputs are line totals.';
NOTIFY pgrst, 'reload schema';
