import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { toast } from "sonner";
import { advanceStudioSample, listStudioSamples, studioSamplesKey } from "@/lib/studioSamples";
import {
  httpsLink,
  nextSampleStatuses,
  sampleRequestDraft,
  sampleStatuses,
  sampleVendorRoutes,
  type SampleRequest,
  type SampleStatus,
} from "@/lib/boardSampleReview";

const actions: Partial<Record<SampleStatus, string>> = {
  ordered: "Record vendor confirmation",
  in_transit: "Record tracking",
  received: "Confirm physical receipt",
  on_hand: "Mark on hand",
};

export function ProcurementSamples({
  projectId,
  projects,
}: {
  projectId?: string;
  projects: ReadonlyArray<{ id: string; name: string }>;
}) {
  const queryClient = useQueryClient();
  const {
    data = [],
    isPending,
    error,
    refetch,
  } = useQuery({
    queryKey: studioSamplesKey,
    queryFn: listStudioSamples,
    refetchOnMount: "always",
  });
  const [record, setRecord] = useState<{ row: SampleRequest; status: SampleStatus } | null>(null);
  const [input, setInput] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [warning, setWarning] = useState("");
  const projectNames = useMemo(() => new Map(projects.map((p) => [p.id, p.name])), [projects]);
  const groups = new Map<string, SampleRequest[]>();
  for (const row of data.filter((r) => !projectId || r.project_id === projectId)) {
    groups.set(row.vendor, [...(groups.get(row.vendor) ?? []), row]);
  }
  function open(row: SampleRequest, status: SampleStatus) {
    setInput({
      orderNumber: row.order_number ?? "",
      trackingUrl: row.tracking_url ?? "",
      location: row.location ?? "",
      sampleSku: row.sample_sku ?? "",
    });
    setWarning("");
    setRecord({ row, status });
  }
  async function save() {
    if (!record) return;
    setBusy(true);
    setWarning("");
    try {
      await advanceStudioSample(record.row, record.status, input);
      await queryClient.invalidateQueries({ queryKey: studioSamplesKey });
      setRecord(null);
      toast.success("Sample updated.");
    } catch (e) {
      setWarning(e instanceof Error ? e.message : "Could not save the sample.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="mb-8 space-y-4 rounded-lg border p-5">
      <h2 className="font-display text-3xl">Samples</h2>
      <p className="text-sm text-muted-foreground">
        Approved samples are ready for checkout, not ordered. Verify the exact swatch, total and
        ship-to at the vendor. Record a confirmation only after the order goes through.
      </p>
      {isPending && <p role="status">Loading samples…</p>}
      {error && (
        <p role="alert">
          Could not load samples.{" "}
          <button className="underline" onClick={() => void refetch()}>
            Retry
          </button>
        </p>
      )}
      {!isPending && !error && groups.size === 0 && (
        <p className="text-sm">
          No samples yet. Add or approve them in the Send to Design Board review.
        </p>
      )}
      {[...groups]
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([vendor, rows]) => {
          const approved = rows.filter((row) => row.status === "approved");
          const routes = approved.map(sampleVendorRoutes);
          const direct = routes.find((r) => r.direct)?.direct;
          const materialBank = routes.find((r) => r.materialBank)?.materialBank;
          return (
            <details key={vendor} className="rounded border p-3" open>
              <summary className="cursor-pointer font-medium">
                {vendor} · {rows.length} {rows.length === 1 ? "sample" : "samples"}
                {approved.length ? ` · ${approved.length} ready` : ""}
              </summary>
              {approved.length > 0 && (
                <div className="my-3 flex flex-wrap gap-2">
                  {direct && (
                    <Button asChild size="sm" variant="outline">
                      <a href={direct} target="_blank" rel="noopener noreferrer">
                        Open vendor sample site
                      </a>
                    </Button>
                  )}
                  {materialBank && materialBank !== direct && (
                    <Button asChild size="sm" variant="outline">
                      <a href={materialBank} target="_blank" rel="noopener noreferrer">
                        Check Material Bank
                      </a>
                    </Button>
                  )}
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={async () => {
                      try {
                        await navigator.clipboard.writeText(sampleRequestDraft(approved));
                        toast.success("Sample request copied. Nothing was sent.");
                      } catch {
                        toast.error("Clipboard unavailable. Use the draft below.");
                      }
                    }}
                  >
                    Copy sample request
                  </Button>
                  <details className="w-full text-sm">
                    <summary className="cursor-pointer text-muted-foreground">
                      View sample request draft
                    </summary>
                    <textarea
                      readOnly
                      aria-label="Sample request draft"
                      className="mt-2 min-h-36 w-full rounded border bg-background p-2"
                      value={sampleRequestDraft(approved)}
                    />
                  </details>
                </div>
              )}
              {rows.map((row) => {
                const product = httpsLink(row.product_url);
                const tracking = httpsLink(row.tracking_url);
                return (
                  <div
                    key={row.id}
                    className="flex flex-wrap items-start justify-between gap-3 border-t py-3 text-sm"
                  >
                    <div className="min-w-0">
                      <p className="font-medium">
                        {product ? (
                          <a
                            className="underline"
                            href={product.href}
                            target="_blank"
                            rel="noopener noreferrer"
                          >
                            {row.product_name}
                          </a>
                        ) : (
                          row.product_name
                        )}
                      </p>
                      <p>
                        {[
                          row.finish,
                          row.variant_size,
                          `Product SKU ${row.product_sku}`,
                          row.sample_sku && `Sample SKU ${row.sample_sku}`,
                        ]
                          .filter(Boolean)
                          .join(" · ")}
                      </p>
                      <p className="text-muted-foreground">
                        {[
                          projectNames.get(row.project_id ?? ""),
                          row.room_name,
                          sampleStatuses[row.status],
                          row.order_number && `Order ${row.order_number}`,
                          row.location,
                        ]
                          .filter(Boolean)
                          .join(" · ")}{" "}
                        {tracking && (
                          <a
                            className="underline"
                            href={tracking.href}
                            target="_blank"
                            rel="noopener noreferrer"
                          >
                            Track sample
                          </a>
                        )}
                      </p>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {nextSampleStatuses(row.status).map((status) => (
                        <Button
                          type="button"
                          key={status}
                          size="sm"
                          variant="outline"
                          onClick={() => open(row, status)}
                        >
                          {actions[status]}
                        </Button>
                      ))}
                    </div>
                  </div>
                );
              })}
            </details>
          );
        })}
      <Dialog
        open={!!record}
        onOpenChange={(open) => {
          if (!open && !busy) setRecord(null);
        }}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{record && actions[record.status]}</DialogTitle>
            <DialogDescription>
              {record?.row.product_name} · {record?.row.finish}
            </DialogDescription>
          </DialogHeader>
          {record && (
            <form
              className="space-y-3"
              onSubmit={(e) => {
                e.preventDefault();
                void save();
              }}
            >
              {[
                ...(record.status === "ordered"
                  ? [
                      {
                        key: "orderNumber",
                        label: "Vendor order / confirmation number",
                        required: true,
                        max: 150,
                      },
                      {
                        key: "sampleSku",
                        label: "Verified sample SKU (if supplied)",
                        required: false,
                        max: 128,
                      },
                    ]
                  : []),
                ...(record.status === "in_transit"
                  ? [
                      {
                        key: "trackingUrl",
                        label: "Verified tracking URL",
                        required: true,
                        max: 4000,
                      },
                    ]
                  : []),
                ...(record.status === "on_hand"
                  ? [
                      {
                        key: "location",
                        label: "Physical sample location",
                        required: true,
                        max: 200,
                      },
                    ]
                  : []),
              ].map((field) => (
                <label key={field.key} className="block text-sm">
                  {field.label}
                  <input
                    required={field.required}
                    maxLength={field.max}
                    className="mt-1 w-full rounded border bg-background p-2"
                    value={input[field.key] ?? ""}
                    onChange={(e) => setInput((v) => ({ ...v, [field.key]: e.target.value }))}
                  />
                </label>
              ))}
              {record.status === "received" && (
                <p className="text-sm">
                  Confirm that this exact sample physically arrived. A vendor order confirmation is
                  not proof of receipt.
                </p>
              )}
              {warning && (
                <p role="alert" className="text-sm text-red-800">
                  {warning}
                </p>
              )}
              <Button type="submit" disabled={busy}>
                {busy ? "Saving…" : "Save status"}
              </Button>
            </form>
          )}
        </DialogContent>
      </Dialog>
    </section>
  );
}
