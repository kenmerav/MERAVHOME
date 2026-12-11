import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { scrapeProductUrl } from "@/lib/productScrape";
import { cleanProductDetail, productColorFinish } from "@/lib/productDetails";
import { Check, ExternalLink, X } from "lucide-react";

export type ReviewSelection = {
  id: string;
  name: string;
  category?: string | null;
  finish: string;
  size: string;
  catalogFinish: string;
  catalogSize: string;
  issues: string[];
  url: string | null;
};

export function BoardDetailReview({
  title,
  items,
  onSelect,
  onClose,
}: {
  title: string;
  items: ReviewSelection[];
  onSelect: (id: string) => void;
  onClose: () => void;
}) {
  const [drafts, setDrafts] = useState<Record<string, { finish?: string; size?: string }>>({});
  const [confirmed, setConfirmed] = useState<Record<string, boolean>>({});
  const [confirmedFinishes, setConfirmedFinishes] = useState<Record<string, string>>({});
  const [focus, setFocus] = useState("");
  const [view, setView] = useState<"items" | "finishes">("items");
  const item = items.find((i) => i.id === focus) ?? items.find((i) => !confirmed[i.id]) ?? items[0];
  const url = item?.url?.trim() || "";
  const reviewType = [item?.name, item?.category].join(" ");
  const isShowerFaucet = /\bshower[ -]+(?:faucet|trim|system)\b|\bfaucet[ -]+shower\b/i.test(
    reviewType,
  );
  const needsMeasurements =
    !isShowerFaucet &&
    /\b(?:tiles?|mosaics?|pavers?|flooring|planks?|mirrors?|rugs?|sinks?|drains?|bathtubs?|appliances?|furniture|vanit(?:y|ies))\b/i.test(
      reviewType,
    );
  const lookup = useQuery({
    queryKey: ["board-review-product", url],
    queryFn: () => scrapeProductUrl(url, fetch, { maxAttempts: 1 }),
    enabled:
      /^https?:\/\//i.test(url) &&
      !!item &&
      (!item.finish.trim() || (needsMeasurements && !item.size.trim())),
    retry: false,
    staleTime: 600_000,
    refetchOnWindowFocus: false,
  });
  const product = lookup.data?.variant_unresolved ? undefined : lookup.data;
  const sizeRequired =
    needsMeasurements || (!isShowerFaucet && (product?.size_options?.length ?? 0) > 1);
  const finishes = product?.color_options?.map(cleanProductDetail).filter(Boolean) ?? [];
  const suggested = {
    finish: product
      ? productColorFinish(product) || (finishes.length === 1 ? finishes[0] : "")
      : "",
    size: cleanProductDetail(product?.dimensions || product?.selected_size),
  };
  const value = item && {
    finish: drafts[item.id]?.finish ?? (item.finish.trim() || suggested.finish),
    size: drafts[item.id]?.size ?? (item.size.trim() || suggested.size),
  };
  const remaining = items.filter((i) => !confirmed[i.id]).length;
  function edit(field: "size" | "finish", text: string) {
    if (!item || !value) return;
    setFocus(item.id);
    if (field === "finish") setConfirmedFinishes((previous) => ({ ...previous, [item.id]: "" }));
    setConfirmed((c) => ({ ...c, [item.id]: false }));
    setDrafts((d) => ({ ...d, [item.id]: { ...d[item.id], [field]: text } }));
  }
  function pick(id: string) {
    setFocus(id);
    onSelect(id);
    setView("items");
  }
  return (
    <aside
      aria-label="Review room details"
      className="fixed right-0 top-0 z-50 flex h-dvh w-[min(420px,100vw)] flex-col border-l border-stone-300 bg-[#faf9f6] text-stone-900 shadow-2xl"
    >
      <header className="border-b border-stone-200 px-6 py-5">
        <div className="flex items-center justify-between">
          <span className="eyebrow">{title}</span>
          <button aria-label="Close detail review" onClick={onClose}>
            <X size={19} />
          </button>
        </div>
        <h2 className="font-display mt-2 text-3xl">Review details</h2>
        <p className="mt-1 text-sm text-stone-600">
          {remaining} of {items.length} selections to review
        </p>
      </header>
      <div className="flex border-b bg-white">
        {(["items", "finishes"] as const).map((v) => (
          <button
            key={v}
            onClick={() => setView(v)}
            aria-pressed={v === view}
            className={
              "flex-1 py-3 text-sm " +
              (v === view ? "border-b-2 border-stone-800 font-semibold" : "text-stone-500")
            }
          >
            {v === "items" ? "Item details" : "Room finishes"}
          </button>
        ))}
      </div>
      <div className="flex-1 space-y-4 overflow-y-auto p-5">
        {!items.length && <p>No material selections on this page.</p>}
        {view === "finishes"
          ? items.map((i) => (
              <button
                key={i.id}
                onClick={() => pick(i.id)}
                className="block w-full border-b py-3 text-left"
              >
                <strong className="block text-sm">{i.name}</strong>
                <span className="text-sm text-stone-600">
                  {(drafts[i.id]?.finish ?? i.finish) || "Finish needed"}
                </span>
              </button>
            ))
          : item &&
            value && (
              <>
                <label className="block text-sm font-semibold">
                  Selection
                  <select
                    value={item.id}
                    onChange={(e) => pick(e.target.value)}
                    className="mt-2 w-full rounded border bg-white px-3 py-2 font-normal"
                  >
                    {items.map((i) => (
                      <option key={i.id} value={i.id}>
                        {confirmed[i.id] ? "✓ " : ""}
                        {i.name}
                      </option>
                    ))}
                  </select>
                </label>
                <section className="space-y-4 rounded border border-stone-200 bg-white p-4">
                  {(["finish", "size"] as const)
                    .filter((field) => field === "finish" || sizeRequired || !!item.size.trim())
                    .map((field) => (
                      <label key={field} className="block text-sm font-semibold">
                        {field === "finish"
                          ? "Selected color / finish"
                          : sizeRequired
                            ? "Selected dimensions"
                            : "Dimensions (optional)"}
                        <input
                          className="mt-1 w-full rounded border px-3 py-2 font-normal"
                          value={value[field]}
                          placeholder={
                            field === "finish" ? "Enter finish" : "Enter dimensions and units"
                          }
                          onChange={(e) => edit(field, e.target.value)}
                        />
                        <span className="mt-1 block text-xs font-normal text-stone-500">
                          {!item[field].trim() && suggested[field]
                            ? "Suggested from product link · Review before confirming"
                            : "Catalog · " +
                              ((field === "size" ? item.catalogSize : item.catalogFinish) ||
                                "No value on file")}
                        </span>
                      </label>
                    ))}
                  {!item.finish.trim() && finishes.length > 1 && (
                    <div className="flex flex-wrap gap-2" aria-label="Published finish choices">
                      {finishes.map((finish) => (
                        <button
                          key={finish}
                          type="button"
                          className="rounded border px-2 py-1 text-xs"
                          onClick={() => edit("finish", finish)}
                        >
                          {finish}
                        </button>
                      ))}
                    </div>
                  )}
                  {sizeRequired && value.finish.trim() && !value.size.trim() && (
                    <button
                      type="button"
                      disabled={confirmedFinishes[item.id] === value.finish}
                      className="block rounded border px-3 py-2 text-sm disabled:opacity-60"
                      onClick={() => {
                        setDrafts((previous) => ({
                          ...previous,
                          [item.id]: { ...previous[item.id], finish: value.finish },
                        }));
                        setConfirmedFinishes((previous) => ({
                          ...previous,
                          [item.id]: value.finish,
                        }));
                      }}
                    >
                      {confirmedFinishes[item.id] === value.finish
                        ? "Finish confirmed"
                        : "Confirm finish"}
                    </button>
                  )}
                  {lookup.isFetching && (
                    <p role="status" className="text-xs">
                      Reading product details…
                    </p>
                  )}
                  {lookup.isError && (
                    <p role="status" className="text-xs">
                      Couldn’t read this product page.{" "}
                      <button className="underline" onClick={() => lookup.refetch()}>
                        Try again
                      </button>
                    </p>
                  )}
                  {lookup.isSuccess &&
                    ((!item.finish.trim() && !suggested.finish && !finishes.length) ||
                      (sizeRequired && !item.size.trim() && !suggested.size)) && (
                      <p className="text-xs">Enter any details the product link couldn’t supply.</p>
                    )}
                  {item.url && /^https?:\/\//i.test(item.url) && (
                    <a
                      className="inline-flex items-center gap-1 text-sm underline"
                      href={item.url}
                      target="_blank"
                      rel="noreferrer"
                    >
                      Open product source <ExternalLink size={13} />
                    </a>
                  )}
                </section>
                {item.issues.length > 0 && (
                  <div className="rounded border border-amber-200 bg-amber-50 p-3 text-sm">
                    Still needed for Materials: {item.issues.join(", ")}
                  </div>
                )}
                <button
                  disabled={
                    (sizeRequired && !value.size.trim()) ||
                    !value.finish.trim() ||
                    confirmed[item.id]
                  }
                  onClick={() => {
                    setFocus(item.id);
                    onSelect(item.id);
                    setDrafts((d) => ({ ...d, [item.id]: { ...value } }));
                    setConfirmed((c) => ({ ...c, [item.id]: true }));
                  }}
                  className="flex w-full items-center justify-center gap-2 rounded bg-stone-900 py-3 text-sm text-white disabled:opacity-45"
                >
                  <Check size={15} />
                  {confirmed[item.id]
                    ? sizeRequired
                      ? "Dimensions and finish confirmed"
                      : "Finish confirmed"
                    : sizeRequired
                      ? "Confirm dimensions and finish"
                      : "Confirm finish"}
                </button>
              </>
            )}
      </div>
      <footer className="border-t px-5 py-3 text-xs text-stone-500">
        Review confirmations last until you close this panel.
      </footer>
    </aside>
  );
}
