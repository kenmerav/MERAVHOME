import { directCostNet, type DirectCost } from "./projectProfitability";

export const COST_BUCKETS = [
  "furniture",
  "construction_materials",
  "outsourced_design",
  "freight_receiving_install",
  "payment_processing",
  "other_unclassified",
] as const;
export type CostBucket = (typeof COST_BUCKETS)[number];
export const COST_BUCKET_LABELS: Record<CostBucket, string> = {
  furniture: "Furniture & furnishings",
  construction_materials: "Construction materials & fixtures",
  outsourced_design: "Outsourced design",
  freight_receiving_install: "Freight, receiving & installation",
  payment_processing: "Payment processing",
  other_unclassified: "Other / unclassified",
};

export type CostClassification = {
  report_year: number;
  cost_id: string;
  bucket: CostBucket;
  source: string;
  details: Record<string, unknown>;
  created_at: string;
  updated_at: string;
};

export type CostAllocation = { bucket: CostBucket; amount: number };
type ClassifiedCost = {
  cost: DirectCost;
  allocations: CostAllocation[];
  source: string | null;
  status: "verified" | "source-category" | "unclassified" | "invalid";
  issue: string | null;
};

const isBucket = (value: unknown): value is CostBucket =>
  COST_BUCKETS.includes(value as CostBucket);

function categoryBucket(cost: DirectCost): CostBucket {
  if (cost.category === "Outsourced design / Blue Sky") return "outsourced_design";
  if (["Freight", "Receiving & storage", "Installation"].includes(cost.category))
    return "freight_receiving_install";
  if (cost.category === "Payment processing") return "payment_processing";
  // Products & materials may be construction, furniture, or mixed. Do not
  // infer a category from a vendor name, price, or other unverified guess.
  return "other_unclassified";
}

function parseSignedCents(value: unknown): number | null {
  if (typeof value !== "number" || !Number.isFinite(value)) return null;
  const cents = Math.round(value * 100);
  return Number.isSafeInteger(cents) && Math.abs(value * 100 - cents) < 0.000001 ? cents : null;
}

/** Allocates an existing net expense; never appends new dollars to project cost. */
export function classifyDirectCost(
  cost: DirectCost,
  classification?: CostClassification,
): ClassifiedCost {
  const net = directCostNet(cost);
  const cents = Math.round(net * 100);
  const fallback = (
    status: ClassifiedCost["status"],
    issue: string | null,
    bucket: CostBucket = "other_unclassified",
  ): ClassifiedCost => ({
    cost,
    allocations: [{ bucket, amount: cents / 100 }],
    source: classification?.source ?? null,
    status,
    issue,
  });
  if (!classification) {
    const bucket = categoryBucket(cost);
    return fallback(
      bucket === "other_unclassified" ? "unclassified" : "source-category",
      null,
      bucket,
    );
  }

  if (
    !isBucket(classification.bucket) ||
    typeof classification.source !== "string" ||
    !classification.source.trim()
  ) {
    return fallback("invalid", "Missing verified classification or source.");
  }
  if (classification.details && Object.hasOwn(classification.details, "allocations")) {
    const candidate = classification.details.allocations;
    if (!Array.isArray(candidate) || !candidate.length)
      return fallback("invalid", "Missing or empty mixed-cost allocation.");
    const combined = new Map<CostBucket, number>();
    for (const part of candidate) {
      const bucket = part?.bucket;
      const partCents = parseSignedCents(part?.amount);
      if (
        !isBucket(bucket) ||
        partCents === null ||
        (cents >= 0 && partCents < 0) ||
        (cents <= 0 && partCents > 0)
      ) {
        return fallback(
          "invalid",
          "Invalid bucket, cent precision or sign in mixed-cost allocation.",
        );
      }
      combined.set(bucket, (combined.get(bucket) ?? 0) + partCents);
    }
    if ([...combined.values()].reduce((total, value) => total + value, 0) !== cents)
      return fallback(
        "invalid",
        "Mixed-cost allocation does not equal the documented net expense.",
      );
    return {
      cost,
      allocations: [...combined].map(([bucket, value]) => ({ bucket, amount: value / 100 })),
      source: classification.source,
      status: "verified",
      issue: null,
    };
  }
  return fallback("verified", null, classification.bucket);
}

export function summarizeClassifiedCosts(
  year: number,
  costs: DirectCost[],
  classifications: CostClassification[],
) {
  const current = new Map(
    classifications.filter((item) => item.report_year === year).map((item) => [item.cost_id, item]),
  );
  const lines = costs.map((cost) => classifyDirectCost(cost, current.get(cost.id)));
  const cents = Object.fromEntries(COST_BUCKETS.map((bucket) => [bucket, 0])) as Record<
    CostBucket,
    number
  >;
  for (const line of lines) {
    for (const part of line.allocations) cents[part.bucket] += Math.round(part.amount * 100);
  }
  const buckets = Object.fromEntries(
    COST_BUCKETS.map((bucket) => [bucket, cents[bucket] / 100]),
  ) as Record<CostBucket, number>;
  return {
    buckets,
    lines,
    netTotal: COST_BUCKETS.reduce((total, bucket) => total + cents[bucket], 0) / 100,
    issues: lines.filter((line) => line.issue),
    unclassifiedCount: lines.filter((line) =>
      line.allocations.some((part) => part.bucket === "other_unclassified"),
    ).length,
  };
}
