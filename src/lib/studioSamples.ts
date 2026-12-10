import { supabase } from "@/integrations/supabase/client";
import {
  httpsLink,
  nextSampleStatuses,
  type SampleRequest,
  type SampleStatus,
  type SampleVariant,
} from "./boardSampleReview";

// This additive table is versioned by the samples migration.
const table = () => supabase.from("studio_sample_requests");
export const studioSamplesKey = ["studio-sample-requests"] as const;

export async function listStudioSamples(): Promise<SampleRequest[]> {
  const result: SampleRequest[] = [];
  for (let start = 0; ; start += 500) {
    const { data, error } = await table()
      .select("*")
      .order("id")
      .range(start, start + 499);
    if (error) throw new Error(error.message);
    const page = (data ?? []) as SampleRequest[];
    result.push(...page);
    if (page.length < 500) return result;
  }
}

export async function saveSampleApprovals(
  variants: Array<SampleVariant & { sample_sku?: string }>,
  projectId: string,
  roomName: string,
) {
  const rows = Array.from(new Map(variants.map((s) => [s.source_key, s])).values()).map((s) => ({
    ...s,
    sample_sku: s.sample_sku?.trim() || null,
    project_id: projectId,
    room_name: roomName,
    status: "approved",
  }));
  if (!rows.length) return 0;
  const { data, error } = await table()
    .upsert(rows, { onConflict: "source_key", ignoreDuplicates: true })
    .select("id");
  if (error) throw new Error(error.message);
  return data?.length ?? 0;
}

export async function setSampleOnHand(
  variant: SampleVariant,
  projectId: string,
  roomName: string,
  location: string,
) {
  if (!location.trim()) throw new Error("Enter the physical sample location.");
  const { data, error } = await table()
    .upsert(
      {
        ...variant,
        project_id: projectId,
        room_name: roomName,
        status: "on_hand",
        location: location.trim(),
      },
      { onConflict: "source_key", ignoreDuplicates: true },
    )
    .select("id");
  if (error) throw new Error(error.message);
  if (!data?.length)
    throw new Error(
      "This exact sample already has a record. Update it under Procurement → Samples.",
    );
}

export async function advanceStudioSample(
  row: SampleRequest,
  status: SampleStatus,
  input: {
    orderNumber?: string;
    trackingUrl?: string;
    location?: string;
    sampleSku?: string;
  },
) {
  if (!nextSampleStatuses(row.status).includes(status))
    throw new Error("Invalid sample status change.");
  const order = input.orderNumber?.trim() || row.order_number;
  const tracking = input.trackingUrl?.trim() || row.tracking_url;
  const location = input.location?.trim() || row.location;
  if (status === "ordered" && !order) throw new Error("Enter the order or confirmation number.");
  if (status === "in_transit" && !httpsLink(tracking))
    throw new Error("Enter the verified HTTPS tracking link.");
  if (status === "on_hand" && !location) throw new Error("Enter the physical sample location.");
  const { data, error } = await table()
    .update({
      status,
      order_number: order,
      tracking_url: tracking,
      location,
      sample_sku: input.sampleSku?.trim() || row.sample_sku,
    })
    .eq("id", row.id)
    .eq("status", row.status)
    .eq("updated_at", row.updated_at)
    .select("id");
  if (error) throw new Error(error.message);
  if (!data?.length) throw new Error("Sample changed. Refresh before updating it.");
}
