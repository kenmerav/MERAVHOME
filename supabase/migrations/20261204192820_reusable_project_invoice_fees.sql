CREATE TABLE public.project_invoice_fees (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id uuid NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE,
  name text NOT NULL CHECK (length(name) BETWEEN 1 AND 120 AND name = btrim(name)),
  our_cost numeric(12,2) NOT NULL CHECK (our_cost >= 0 AND our_cost < 'NaN'::numeric),
  client_price numeric(12,2) NOT NULL CHECK (client_price > 0 AND client_price < 'NaN'::numeric),
  taxable boolean NOT NULL DEFAULT false,
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  revision integer NOT NULL DEFAULT 1 CHECK (revision > 0)
);

CREATE INDEX project_invoice_fees_project_idx ON public.project_invoice_fees(project_id);
CREATE UNIQUE INDEX project_invoice_fees_active_name_idx
  ON public.project_invoice_fees(project_id, lower(name)) WHERE active;

ALTER TABLE public.project_invoice_fees ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.project_invoice_fees FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT ON public.project_invoice_fees TO authenticated;
GRANT UPDATE (name, our_cost, client_price, taxable, active, revision)
  ON public.project_invoice_fees TO authenticated;
CREATE POLICY "Ken and Katie manage reusable invoice fees"
ON public.project_invoice_fees FOR ALL TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM public.user_profiles profile
    WHERE profile.id = (SELECT auth.uid()) AND profile.is_active = true
      AND lower(profile.email) IN ('ken@meravinteriors.com', 'katie@meravinteriors.com')
  )
)
WITH CHECK (
  EXISTS (
    SELECT 1 FROM public.user_profiles profile
    WHERE profile.id = (SELECT auth.uid()) AND profile.is_active = true
      AND lower(profile.email) IN ('ken@meravinteriors.com', 'katie@meravinteriors.com')
  )
);

-- Snapshot our costs separately: only client prices belong in the invoice data or HTML.
CREATE FUNCTION public.snapshot_project_invoice_fee_costs() RETURNS trigger
LANGUAGE plpgsql SECURITY INVOKER SET search_path = ''
AS $$
DECLARE
  payload jsonb;
  snapshot jsonb;
  fee_entries jsonb;
BEGIN
  IF NEW.project_id IS NULL OR NEW.raw_text IS NULL THEN RETURN NEW; END IF;
  BEGIN
    payload := NEW.raw_text::jsonb;
  EXCEPTION WHEN invalid_text_representation THEN
    RETURN NEW;
  END;
  fee_entries := payload #> '{totals,serviceFees}';
  IF payload->>'type' IS DISTINCT FROM 'product_invoice'
     OR jsonb_typeof(fee_entries) IS DISTINCT FROM 'array' THEN RETURN NEW; END IF;
  IF NOT EXISTS (SELECT 1 FROM jsonb_array_elements(fee_entries) AS entry(value)
                 WHERE entry.value ? 'projectFeeId') THEN RETURN NEW; END IF;

  SELECT jsonb_object_agg((entry.position - 1)::text, fee.our_cost)
    INTO snapshot
    FROM jsonb_array_elements(fee_entries) WITH ORDINALITY AS entry(value, position)
    JOIN public.project_invoice_fees fee
      ON fee.project_id = NEW.project_id AND fee.id::text = entry.value->>'projectFeeId';
  IF snapshot IS NOT NULL THEN
    INSERT INTO public.product_invoice_internal_costs (invoice_id, fee_costs)
    VALUES (NEW.id, snapshot) ON CONFLICT (invoice_id) DO NOTHING;
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.snapshot_project_invoice_fee_costs() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.snapshot_project_invoice_fee_costs() TO authenticated;
CREATE TRIGGER snapshot_project_invoice_fee_costs
AFTER INSERT ON public.financial_invoices
FOR EACH ROW EXECUTE FUNCTION public.snapshot_project_invoice_fee_costs();
