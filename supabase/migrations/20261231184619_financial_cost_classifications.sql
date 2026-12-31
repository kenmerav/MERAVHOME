-- Source-backed cost classification for annual reporting only.
-- Original project costs and receipts remain unchanged.
CREATE TABLE public.financial_cost_classifications (
  report_year integer NOT NULL CHECK (report_year BETWEEN 2000 AND 2100),
  cost_id text NOT NULL CHECK (length(btrim(cost_id)) > 0),
  bucket text NOT NULL CHECK (bucket IN ('furniture','construction_materials','outsourced_design','freight_receiving_install','payment_processing','other_unclassified')),
  source text NOT NULL CHECK (length(btrim(source)) > 0),
  details jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(details) = 'object'),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (report_year, cost_id)
);
ALTER TABLE public.financial_cost_classifications ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.financial_cost_classifications FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON public.financial_cost_classifications TO authenticated;
CREATE POLICY "Ken and Katie financial cost classifications"
ON public.financial_cost_classifications FOR ALL TO authenticated
USING (EXISTS (
  SELECT 1 FROM public.user_profiles profile
  WHERE profile.id = (SELECT auth.uid()) AND profile.is_active = true
    AND lower(profile.email) IN ('ken@meravinteriors.com','katie@meravinteriors.com')
))
WITH CHECK (EXISTS (
  SELECT 1 FROM public.user_profiles profile
  WHERE profile.id = (SELECT auth.uid()) AND profile.is_active = true
    AND lower(profile.email) IN ('ken@meravinteriors.com','katie@meravinteriors.com')
));
