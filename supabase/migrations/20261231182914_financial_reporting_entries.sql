-- Separate annual reporting ledger: original financial invoices, payment records,
-- project records and project_profitability are never updated by this layer.
CREATE TABLE public.financial_reporting_entries (
  report_year integer NOT NULL CHECK (report_year BETWEEN 2000 AND 2100),
  entry_key text NOT NULL CHECK (length(btrim(entry_key)) > 0),
  entry_type text NOT NULL CHECK (entry_type IN ('receipt_mapping','project_group','direct_cost','overhead','invoice_review','flag')),
  project_id uuid REFERENCES public.projects(id) ON DELETE RESTRICT,
  report_group text CHECK (report_group IS NULL OR length(btrim(report_group)) > 0),
  amount numeric(14,2) CHECK (amount IS NULL OR amount >= 0),
  source text NOT NULL CHECK (length(btrim(source)) > 0),
  details jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(details) = 'object'),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (report_year, entry_key),
  CHECK (entry_type <> 'project_group' OR (project_id IS NOT NULL AND report_group IS NOT NULL AND amount IS NULL)),
  CHECK (entry_type <> 'receipt_mapping' OR (amount IS NOT NULL AND (project_id IS NOT NULL OR report_group IS NOT NULL))),
  CHECK (entry_type <> 'direct_cost' OR (amount IS NOT NULL AND (project_id IS NOT NULL OR report_group IS NOT NULL))),
  CHECK (entry_type <> 'overhead' OR (amount IS NOT NULL AND project_id IS NULL AND report_group IS NULL))
);
ALTER TABLE public.financial_reporting_entries ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.financial_reporting_entries FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON public.financial_reporting_entries TO authenticated;
CREATE POLICY "Ken and Katie financial reporting"
ON public.financial_reporting_entries FOR ALL TO authenticated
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
-- One source project can have only one explicit grouping per annual report.
CREATE UNIQUE INDEX financial_reporting_one_group_per_project
 ON public.financial_reporting_entries(report_year,project_id) WHERE entry_type='project_group';
-- Avoid duplicate mapped Stripe payment intents in an annual report.
CREATE UNIQUE INDEX financial_reporting_unique_payment_intent
 ON public.financial_reporting_entries(report_year,(details->>'payment_intent_id'))
 WHERE entry_type='receipt_mapping' AND (details->>'payment_intent_id') IS NOT NULL;
