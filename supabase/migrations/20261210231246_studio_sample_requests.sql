-- Internal physical sample queue, separate from product procurement and invoices.
CREATE TABLE public.studio_sample_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id uuid REFERENCES public.projects(id) ON DELETE SET NULL,
  room_name text NOT NULL CHECK (length(btrim(room_name)) BETWEEN 1 AND 200),
  source_key text NOT NULL UNIQUE CHECK (octet_length(source_key) BETWEEN 1 AND 1500),
  product_name text NOT NULL CHECK (length(btrim(product_name)) BETWEEN 1 AND 600),
  product_sku text NOT NULL CHECK (length(btrim(product_sku)) BETWEEN 1 AND 128),
  finish text NOT NULL CHECK (length(btrim(finish)) BETWEEN 1 AND 200),
  vendor text NOT NULL CHECK (length(btrim(vendor)) BETWEEN 1 AND 200),
  variant_size text NOT NULL DEFAULT '' CHECK (length(variant_size) <= 200),
  product_url text NOT NULL CHECK (product_url LIKE 'https://%' AND length(product_url) <= 4000),
  sample_sku text CHECK (length(sample_sku) <= 128),
  status text NOT NULL DEFAULT 'approved' CHECK (status IN ('approved','ordered','in_transit','received','on_hand')),
  order_number text CHECK (length(order_number) <= 150),
  tracking_url text CHECK (tracking_url LIKE 'https://%' AND length(tracking_url) <= 4000),
  location text CHECK (length(location) <= 200),
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  CONSTRAINT studio_sample_order_evidence CHECK (
    status NOT IN ('ordered','in_transit','received') OR coalesce(length(btrim(order_number)),0) > 0
  ),
  CONSTRAINT studio_sample_transit_evidence CHECK (status <> 'in_transit' OR tracking_url IS NOT NULL),
  CONSTRAINT studio_sample_location_evidence CHECK (status <> 'on_hand' OR coalesce(length(btrim(location)),0) > 0)
);
CREATE INDEX studio_sample_requests_project_idx ON public.studio_sample_requests (project_id, status);
ALTER TABLE public.studio_sample_requests ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.studio_sample_requests FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.studio_sample_requests TO authenticated;
GRANT INSERT (project_id,room_name,source_key,product_name,product_sku,finish,vendor,variant_size,product_url,sample_sku,status,location)
  ON public.studio_sample_requests TO authenticated;
GRANT UPDATE (status,order_number,tracking_url,location,sample_sku)
  ON public.studio_sample_requests TO authenticated;

CREATE POLICY "Procurement owners manage samples"
ON public.studio_sample_requests FOR ALL TO authenticated
USING (EXISTS (
  SELECT 1 FROM public.user_profiles AS profile
  WHERE profile.id = (SELECT auth.uid()) AND profile.is_active
    AND lower(profile.email) IN ('ken@meravinteriors.com','katie@meravinteriors.com')
))
WITH CHECK (EXISTS (
  SELECT 1 FROM public.user_profiles AS profile
  WHERE profile.id = (SELECT auth.uid()) AND profile.is_active
    AND lower(profile.email) IN ('ken@meravinteriors.com','katie@meravinteriors.com')
));

CREATE FUNCTION public.enforce_studio_sample_status()
RETURNS trigger
LANGUAGE plpgsql SECURITY INVOKER SET search_path = ''
AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.project_id IS NULL THEN
      RAISE EXCEPTION 'Choose the source project for a new sample';
    END IF;
    IF NEW.status NOT IN ('approved','on_hand') THEN
      RAISE EXCEPTION 'A sample starts as approved or already physically on hand';
    END IF;
  ELSIF OLD.project_id IS NOT NULL AND NEW.project_id IS NULL AND OLD.status = NEW.status THEN
    -- The source project was removed. Keep the physical sample in the library.
    NULL;
  ELSIF NOT (
    (OLD.status = 'approved' AND NEW.status IN ('ordered','on_hand')) OR
    (OLD.status = 'ordered' AND NEW.status IN ('in_transit','received')) OR
    (OLD.status = 'in_transit' AND NEW.status = 'received') OR
    (OLD.status = 'received' AND NEW.status = 'on_hand')
  ) THEN
    RAISE EXCEPTION 'Invalid sample status change';
  END IF;
  NEW.updated_at := clock_timestamp();
  RETURN NEW;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.enforce_studio_sample_status() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER studio_sample_status_guard
BEFORE INSERT OR UPDATE ON public.studio_sample_requests
FOR EACH ROW EXECUTE FUNCTION public.enforce_studio_sample_status();
