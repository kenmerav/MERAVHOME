import type { Product } from "./db";
import { clientPriceFromMarkup, isKnownPrice, normalizeMoneyInput, type MarkupBasis, type QuotedPricing } from "./money";

type CatalogPrice = Pick<Product, "id" | "name" | "price" | "retail_price" | "unit_cost" | "markup_percent">;
type PricingRow = {
  material?: {
    id: string;
    client_product_name?: string | null;
    quoted_line_total?: number | null;
    quoted_line_pricing?: QuotedPricing | null;
  } | null;
  room_product?: { product?: CatalogPrice | null } | null;
};

type MarkupTarget =
  | { kind: "total"; id: string; name: string; previousTotal: number; pricing: QuotedPricing | null }
  | { kind: "catalog"; id: string; name: string; product: CatalogPrice };

export function procurementMarkupTargets(rows: readonly PricingRow[]): MarkupTarget[] {
  const targets = new Map<string, MarkupTarget>();
  for (const row of rows) {
    const material = row.material;
    const product = row.room_product?.product;
    if (material?.quoted_line_total != null) {
      targets.set(`total:${material.id}`, {
        kind: "total", id: material.id, previousTotal: material.quoted_line_total,
        name: material.client_product_name || product?.name || "Selection",
        pricing: material.quoted_line_pricing ?? null,
      });
    } else if (product?.id) {
      targets.set(`catalog:${product.id}`, { kind: "catalog", id: product.id, name: product.name, product });
    }
  }
  return [...targets.values()];
}

export function procurementMarkupPlan(targets: readonly MarkupTarget[], markupBasis: MarkupBasis, markupPercent: number) {
  return targets.map((target) => {
    if (target.kind === "total") {
      const pricing = target.pricing;
      if (!pricing || !isKnownPrice(markupBasis === "retail_price" ? pricing.retail : pricing.cost)) return null;
      const total = clientPriceFromMarkup({ retailPrice: pricing.retail, ourPrice: pricing.cost, markupPercent, markupBasis });
      if (total == null || !isKnownPrice(total) || total >= 1e10) return null;
      return { ...target, total, pricing: { ...pricing, markupBasis, markupPercent } };
    }
    const p = target.product;
    const retail = p.retail_price?.trim() || (p.markup_percent == null ? p.price : null);
    if (!isKnownPrice(markupBasis === "retail_price" ? retail : p.unit_cost)) return null;
    const total = clientPriceFromMarkup({ retailPrice: retail, ourPrice: p.unit_cost, markupPercent, markupBasis });
    if (total == null || !isKnownPrice(total)) return null;
    return {
      ...target,
      patch: {
        markup_percent: markupPercent, markup_basis: markupBasis, price: normalizeMoneyInput(total.toFixed(2)),
        ...(markupBasis === "retail_price" && !p.retail_price?.trim() && retail
          ? { retail_price: normalizeMoneyInput(retail) } : {}),
      },
    };
  }).filter((update) => update !== null);
}
