-- Estimates are private editable snapshots, never financial invoices.
CREATE TABLE public.project_procurement_estimates (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id uuid NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE,
  name text NOT NULL CHECK (length(name) BETWEEN 1 AND 120 AND name = btrim(name)),
  snapshot jsonb NOT NULL CHECK (
    jsonb_typeof(snapshot) = 'object' AND snapshot->>'version' IS NOT DISTINCT FROM '1'
    AND jsonb_typeof(snapshot->'draft') IS NOT DISTINCT FROM 'object'
    AND octet_length(snapshot::text) <= 4194304
  ),
  revision integer NOT NULL DEFAULT 1 CHECK (revision > 0),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX project_procurement_estimates_project_idx
  ON public.project_procurement_estimates (project_id, updated_at DESC, id);

ALTER TABLE public.project_procurement_estimates ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.project_procurement_estimates FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT (project_id, name, snapshot) ON public.project_procurement_estimates TO authenticated;
GRANT UPDATE (name, snapshot, revision, updated_at) ON public.project_procurement_estimates TO authenticated;

CREATE POLICY "Ken and Katie manage procurement estimates"
ON public.project_procurement_estimates FOR ALL TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM public.user_profiles AS profile
    WHERE profile.id = (SELECT auth.uid()) AND profile.is_active = true
      AND lower(profile.email) IN ('ken@meravinteriors.com', 'katie@meravinteriors.com')
  )
)
WITH CHECK (
  EXISTS (
    SELECT 1 FROM public.user_profiles AS profile
    WHERE profile.id = (SELECT auth.uid()) AND profile.is_active = true
      AND lower(profile.email) IN ('ken@meravinteriors.com', 'katie@meravinteriors.com')
  )
);
