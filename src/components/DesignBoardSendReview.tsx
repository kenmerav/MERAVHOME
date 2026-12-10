import { useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import {
  boardReviewFindings,
  isSampleCandidate,
  sampleStatuses,
  sampleVariant,
  sampleVendorRoutes,
  type SampleRequest,
  type SampleSelection,
  type SampleVariant,
} from "@/lib/boardSampleReview";
import { listStudioSamples, saveSampleApprovals, setSampleOnHand } from "@/lib/studioSamples";

export type BoardSendReviewSnapshot = {
  findings: ReturnType<typeof boardReviewFindings>;
  candidates: SampleSelection[];
  existing: SampleRequest[];
  sampleError: boolean;
};

export function DesignBoardSendReview({
  review,
  projectId,
  roomName,
  onClose,
  onSend,
  onEdit,
}: {
  review: BoardSendReviewSnapshot;
  projectId: string;
  roomName: string;
  onClose: () => void;
  onSend: () => Promise<boolean>;
  onEdit: (id: string) => void;
}) {
  const [step, setStep] = useState<"review" | "vendors">("review");
  const [existing, setExisting] = useState(review.existing);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [locations, setLocations] = useState<Record<string, string>>({});
  const [sampleSkus, setSampleSkus] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const sampled = new Map(existing.map((row) => [row.source_key, row]));
  const seen = new Set<string>();
  const candidates = review.candidates
    .filter(isSampleCandidate)
    .map((s) => ({ s, variant: sampleVariant(s) }))
    .filter(
      ({ variant }) =>
        !variant || (!seen.has(variant.source_key) && !!seen.add(variant.source_key)),
    );
  const chosen = candidates.flatMap(({ variant }) =>
    variant && selected.has(variant.source_key) && !sampled.has(variant.source_key)
      ? [variant]
      : [],
  );
  const vendors = new Map<string, SampleVariant[]>();
  for (const item of chosen) vendors.set(item.vendor, [...(vendors.get(item.vendor) ?? []), item]);
  async function run(fn: () => Promise<void>) {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await fn();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save the sample review.");
    } finally {
      setBusy(false);
    }
  }
  function addRecord(
    variant: SampleVariant,
    status: "approved" | "on_hand",
    location: string | null,
  ) {
    setExisting((rows) => [
      ...rows,
      {
        ...variant,
        id: variant.source_key,
        project_id: projectId,
        room_name: roomName,
        status,
        location,
        order_number: null,
        tracking_url: null,
        sample_sku: null,
        updated_at: "",
      },
    ]);
  }
  const stages = [
    {
      title: "Item details",
      rows: review.findings.filter((r) => r.item.length).map((r) => ({ s: r.s, m: r.item })),
    },
    {
      title: "Tile installation",
      rows: review.findings.filter((r) => r.tile.length).map((r) => ({ s: r.s, m: r.tile })),
    },
    {
      title: "Final details and finishes",
      rows: review.findings
        .filter((r) => r.final.length)
        .map((r) => ({ s: r.s, m: r.final.map((f) => `${f.title}: ${f.detail}`) })),
    },
  ];
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !busy) onClose();
      }}
    >
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle className="font-display text-3xl font-normal">
            {step === "review" ? "Review before sending" : "Review sample requests"}
          </DialogTitle>
          <DialogDescription>
            {roomName} ·{" "}
            {step === "review"
              ? "Check what needs attention before the room is added to the Studio board."
              : "Approve exact selections for Procurement. This does not place an order."}
          </DialogDescription>
        </DialogHeader>
        <fieldset disabled={busy} className="min-w-0 space-y-4">
          {step === "review" ? (
            <>
              {stages
                .filter((section) => section.rows.length)
                .map((section) => (
                  <section key={section.title} className="space-y-2 border-t pt-3">
                    <h3 className="font-medium">{section.title}</h3>
                    {section.rows.map(({ s, m }) => (
                      <div
                        key={s.id}
                        className="flex flex-wrap items-start justify-between gap-2 bg-muted/30 p-3 text-sm"
                      >
                        <div className="min-w-0 flex-1">
                          <p className="font-medium">
                            {s.category || s.productName || "Unlabeled item"}
                          </p>
                          <ul className="list-disc pl-5 text-muted-foreground">
                            {m.map((message) => (
                              <li key={message}>{message}</li>
                            ))}
                          </ul>
                        </div>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() => onEdit(s.id)}
                        >
                          Review item
                        </Button>
                      </div>
                    ))}
                  </section>
                ))}
              {(candidates.length > 0 || review.sampleError) && (
                <section className="space-y-3 border-t pt-3">
                  <h3 className="font-medium">Samples needed</h3>
                  {review.sampleError ? (
                    <p className="text-sm text-muted-foreground">
                      Sample records are unavailable right now. You can still send the board.
                    </p>
                  ) : (
                    <>
                      <p className="text-sm text-muted-foreground">
                        Select missing samples or log a physical sample you already have.
                      </p>
                      {candidates.map(({ s, variant }) => {
                        const key = variant?.source_key ?? s.id;
                        const recorded = variant && sampled.get(key);
                        return (
                          <div className="space-y-2 rounded border p-3 text-sm" key={key}>
                            <div className="flex items-start gap-2">
                              {variant && !recorded && (
                                <input
                                  className="mt-1"
                                  type="checkbox"
                                  aria-label={`Select sample for ${variant.product_name}, ${variant.finish}`}
                                  checked={selected.has(key)}
                                  onChange={(e) =>
                                    setSelected((prev) => {
                                      const next = new Set(prev);
                                      if (e.target.checked) next.add(key);
                                      else next.delete(key);
                                      return next;
                                    })
                                  }
                                />
                              )}
                              <div className="min-w-0 flex-1">
                                <p className="font-medium">{s.productName || s.category}</p>
                                <p className="text-muted-foreground">
                                  {variant
                                    ? [
                                        variant.vendor,
                                        variant.product_sku,
                                        variant.finish,
                                        variant.variant_size,
                                      ]
                                        .filter(Boolean)
                                        .join(" · ")
                                    : "Confirm the exact link, product SKU and named finish first."}
                                </p>
                              </div>
                              {recorded ? (
                                <span>
                                  {sampleStatuses[recorded.status]}
                                  {recorded.location ? ` · ${recorded.location}` : ""}
                                </span>
                              ) : !variant ? (
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="outline"
                                  onClick={() => onEdit(s.id)}
                                >
                                  Confirm variant
                                </Button>
                              ) : (
                                <span>Need sample</span>
                              )}
                            </div>
                            {variant && !recorded && (
                              <details>
                                <summary className="cursor-pointer">Already have it?</summary>
                                <div className="mt-2 flex flex-wrap gap-2">
                                  <input
                                    aria-label="Physical sample location"
                                    className="rounded border bg-background p-2"
                                    maxLength={200}
                                    placeholder="Sample location"
                                    value={locations[key] ?? ""}
                                    onChange={(e) =>
                                      setLocations((v) => ({ ...v, [key]: e.target.value }))
                                    }
                                  />
                                  <Button
                                    type="button"
                                    size="sm"
                                    variant="outline"
                                    disabled={!locations[key]?.trim()}
                                    onClick={() =>
                                      void run(async () => {
                                        await setSampleOnHand(
                                          variant,
                                          projectId,
                                          roomName,
                                          locations[key],
                                        );
                                        addRecord(variant, "on_hand", locations[key].trim());
                                      })
                                    }
                                  >
                                    Mark on hand
                                  </Button>
                                </div>
                              </details>
                            )}
                          </div>
                        );
                      })}
                    </>
                  )}
                </section>
              )}
            </>
          ) : (
            <div className="space-y-3">
              {[...vendors].map(([vendor, items]) => (
                <section key={vendor} className="space-y-2 rounded border p-3">
                  <h3 className="font-medium">{vendor}</h3>
                  {items.map((item) => {
                    const routes = sampleVendorRoutes(item);
                    return (
                      <div key={item.source_key} className="border-t pt-2 text-sm">
                        <p>
                          <strong>{item.product_name}</strong> · 1 sample · {item.finish}
                          {item.variant_size ? ` · ${item.variant_size}` : ""}
                        </p>
                        <p className="text-muted-foreground">
                          Product SKU: {item.product_sku} ·{" "}
                          {routes.direct || routes.materialBank
                            ? "Check sample availability online"
                            : "Confirm online or with the rep"}
                        </p>
                        <label className="mt-1 block text-xs">
                          Sample SKU, if verified (optional)
                          <input
                            maxLength={128}
                            className="ml-2 rounded border bg-background p-1"
                            value={sampleSkus[item.source_key] ?? ""}
                            onChange={(e) =>
                              setSampleSkus((v) => ({ ...v, [item.source_key]: e.target.value }))
                            }
                          />
                        </label>
                      </div>
                    );
                  })}
                </section>
              ))}
              <p className="text-sm text-muted-foreground">
                Shipping, tax and the delivery address are confirmed at vendor checkout, before
                placing an order.
              </p>
            </div>
          )}
          {error && (
            <p role="alert" className="text-sm text-red-800">
              {error}
            </p>
          )}
          {notice && (
            <p role="status" className="text-sm text-emerald-800">
              {notice}
            </p>
          )}
          <div className="flex flex-wrap justify-end gap-2 border-t pt-3">
            <Button
              type="button"
              variant="ghost"
              onClick={step === "vendors" ? () => setStep("review") : onClose}
            >
              {step === "vendors" ? "Back" : "Cancel"}
            </Button>
            {step === "review" ? (
              <>
                <Button
                  type="button"
                  variant={chosen.length ? "outline" : "default"}
                  onClick={() =>
                    void run(async () => {
                      if (await onSend()) onClose();
                      else
                        throw new Error(
                          "Could not send the board. Close the review to see the board message.",
                        );
                    })
                  }
                >
                  {notice ? "Send to Design Board" : "Send board only"}
                </Button>
                {chosen.length > 0 && (
                  <Button type="button" onClick={() => setStep("vendors")}>
                    Review {chosen.length} {chosen.length === 1 ? "sample" : "samples"}
                  </Button>
                )}
              </>
            ) : (
              <Button
                type="button"
                disabled={!chosen.length}
                onClick={() =>
                  void run(async () => {
                    const count = await saveSampleApprovals(
                      chosen.map((v) => ({ ...v, sample_sku: sampleSkus[v.source_key] })),
                      projectId,
                      roomName,
                    );
                    if (count === chosen.length) {
                      for (const item of chosen) addRecord(item, "approved", null);
                    } else {
                      // Another session may have ordered or logged the same exact sample.
                      setExisting(await listStudioSamples());
                    }
                    setSelected(new Set());
                    setStep("review");
                    setNotice(
                      count === chosen.length
                        ? `${count} ${count === 1 ? "sample" : "samples"} approved for ordering in Procurement. No order placed.`
                        : "Queue updated. Existing exact samples were not duplicated. No order placed.",
                    );
                  })
                }
              >
                Approve for ordering
              </Button>
            )}
          </div>
        </fieldset>
      </DialogContent>
    </Dialog>
  );
}
