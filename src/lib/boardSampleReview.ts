import { boardCompanionFindings, boardFinalFinishFindings } from "./boardFinalDetails";
import { roomDesignTileIssues } from "./roomDesignTile";
import { ambiguousFinish } from "./selectedFinish";

export type SampleSelection = {
  id: string;
  category: string;
  productName: string;
  finish: string;
  vendor: string;
  sku?: string;
  productId?: string | null;
  url?: string;
  notes?: string;
  quantity?: number | null;
  quantityUnit?: string;
  selectedSize?: string;
  state: string;
};

export type SampleVariant = {
  source_key: string;
  product_name: string;
  product_sku: string;
  finish: string;
  vendor: string;
  product_url: string;
  variant_size: string;
};

export type SampleStatus = "approved" | "ordered" | "in_transit" | "received" | "on_hand";
export type SampleRequest = SampleVariant & {
  id: string;
  project_id: string | null;
  room_name: string;
  status: SampleStatus;
  sample_sku: string | null;
  order_number: string | null;
  tracking_url: string | null;
  location: string | null;
  updated_at: string;
};

export const sampleStatuses: Record<SampleStatus, string> = {
  approved: "Approved · ready to order",
  ordered: "Ordered",
  in_transit: "In transit",
  received: "Received · not shelved",
  on_hand: "On hand",
};

export function httpsLink(raw?: string | null) {
  try {
    const url = new URL(raw?.trim() || "");
    return url.protocol === "https:" && !url.username && !url.password ? url : null;
  } catch {
    return null;
  }
}
function clean(value?: string) {
  return value?.trim().replace(/\s+/g, " ") || "";
}

export function isSampleCandidate(s: SampleSelection) {
  const subject = [s.category, s.productName].join(" ");
  if (/\b(?:grout|rough[- ]in|light bulbs?|shower drains?|cabinet hardware)\b/i.test(subject))
    return false;
  return /tile|stone|countertop|flooring|hardwood|wallpaper|wallcovering|paint|cabinet(?:ry)? (?:finish|sample|paint|stain|veneer)|wood stain|wood veneer|upholster|fabric|draper|(?:^|\s)rugs?\b/i.test(
    subject,
  );
}

export function sampleVariant(s: SampleSelection): SampleVariant | null {
  const url = httpsLink(s.url);
  const sku = clean(s.sku);
  const finish = clean(s.finish);
  const name = clean(s.productName) || clean(s.category);
  const size = clean(s.selectedSize);
  if (
    !url ||
    !sku ||
    !name ||
    !finish ||
    ambiguousFinish(finish) ||
    /^(?:unknown|unspecified|n[/.]?a|tbd|none|default|as shown|see (?:link|photo)|matte|satin|polished|brushed|honed|glossy?)(?: finish)?$/i.test(
      finish,
    )
  )
    return null;
  const hostname = url.hostname.toLowerCase().replace(/^www\./, "");
  const key = [hostname, sku.toLowerCase(), finish.toLowerCase(), size.toLowerCase()];
  return {
    source_key: JSON.stringify(key),
    product_name: name,
    product_sku: sku,
    finish,
    vendor: clean(s.vendor) || hostname,
    product_url: url.href,
    variant_size: size,
  };
}

export function boardReviewFindings(
  items: SampleSelection[],
  roomId: string,
  roomInventory: Parameters<typeof boardCompanionFindings>[1] = [],
  linkedCatalog?: (
    selection: SampleSelection,
  ) => { finish?: string | null; product_url?: string | null } | undefined,
) {
  const inventory = items.map((s) => ({
    roomId,
    label: s.category,
    category: s.category,
    notes: s.notes,
    productUrl: s.url,
    productName: s.productName,
  }));
  return items.flatMap((s, i) => {
    const item: string[] = [];
    if (!clean(s.category)) item.push("Label the item and where it goes.");
    if (!httpsLink(s.url)) item.push("Add the exact product link.");
    if (!(typeof s.quantity === "number" && Number.isFinite(s.quantity) && s.quantity > 0))
      item.push("Confirm quantity.");
    if (!s.quantityUnit) item.push("Confirm quantity unit.");
    const tile = roomDesignTileIssues(s);
    const reference = linkedCatalog?.(s);
    const final = [
      ...boardFinalFinishFindings({
        item: inventory[i],
        finish: s.finish,
        catalogFinish: reference?.finish,
        catalogUrl: reference?.product_url,
      }),
      ...boardCompanionFindings(inventory[i], [...inventory, ...roomInventory]),
    ];
    return item.length || tile.length || final.length ? [{ s, item, tile, final }] : [];
  });
}

export function sampleVendorRoutes(sample: SampleVariant) {
  const host = httpsLink(sample.product_url)?.hostname.replace(/^www\./, "");
  const direct: Record<string, string> = {
    "flooranddecor.com": "https://www.flooranddecor.com/samples.html",
    "edwardmartin.com": "https://www.edwardmartin.com/samples",
    "mcgeeandco.com": "https://www.mcgeeandco.com/pages/request-swatches",
    "twopagescurtains.com": "https://twopagescurtains.com/collections/booklet-swatches",
    "sandbergwallpaper.com": "https://sandbergwallpaper.com/faq",
    "fourhands.com": "https://fourhands.com/",
    "fschumacher.com": "https://www.schumacher.com/",
    "schumacher.com": "https://www.schumacher.com/",
    "materialbank.com": "https://www.materialbank.com/",
  };
  const materialBankCandidate =
    /^(?:materialbank\.com|tilebar\.com|riadtile\.com|artistictile\.com|msisurfaces\.com|sherwin-williams\.com|crossvilleinc\.com)$/i.test(
      host || "",
    );
  return {
    direct: host && Object.hasOwn(direct, host) ? direct[host] : null,
    materialBank: materialBankCandidate ? "https://www.materialbank.com/" : null,
  };
}

export function sampleRequestDraft(samples: SampleRequest[]) {
  return [
    "Hi,",
    "",
    "Could you confirm availability and any shipping charges for one sample of each exact selection below?",
    "",
    ...samples.map(
      (s) =>
        `- ${s.product_name} | ${s.finish}${s.variant_size ? ` | ${s.variant_size}` : ""} | product SKU ${s.product_sku}${s.sample_sku ? ` | sample SKU ${s.sample_sku}` : ""}\n  ${s.product_url}`,
    ),
    "",
    "Please confirm the finish and sample SKU before sending. Thank you!",
  ].join("\n");
}

export function nextSampleStatuses(status: SampleStatus): SampleStatus[] {
  return {
    approved: ["ordered", "on_hand"],
    ordered: ["in_transit", "received"],
    in_transit: ["received"],
    received: ["on_hand"],
    on_hand: [],
  }[status] as SampleStatus[];
}
