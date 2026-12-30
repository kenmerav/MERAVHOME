-- Additive, internal-only reconciliation record. Does not modify existing invoices,
-- pricing, client visibility or accounting integrations. Costs are source-backed,
-- signed by category (vendor credits subtract), and kept distinct from estimates.
CREATE TABLE public.project_profitability (
  project_id uuid PRIMARY KEY REFERENCES public.projects(id) ON DELETE CASCADE,
  invoice_reviews jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(invoice_reviews) = 'object'),
  direct_costs jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(direct_costs) = 'array'),
  costs_reviewed_through date,
  revision integer NOT NULL DEFAULT 1 CHECK (revision > 0),
  updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.project_profitability ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.project_profitability FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON public.project_profitability TO authenticated;
CREATE POLICY "Ken and Katie project profitability"
ON public.project_profitability FOR ALL TO authenticated
USING (EXISTS (
  SELECT 1 FROM public.user_profiles profile
  WHERE profile.id = (SELECT auth.uid()) AND profile.is_active = true
  AND lower(profile.email) IN ('ken@meravinteriors.com', 'katie@meravinteriors.com')
))
WITH CHECK (EXISTS (
  SELECT 1 FROM public.user_profiles profile
  WHERE profile.id = (SELECT auth.uid()) AND profile.is_active = true
  AND lower(profile.email) IN ('ken@meravinteriors.com', 'katie@meravinteriors.com')
));
