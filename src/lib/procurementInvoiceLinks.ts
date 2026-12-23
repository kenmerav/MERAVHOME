// A material keeps its ID when the first Procurement edit creates a legacy
// tracking record. Resolve either identifier, but always require the same
// product and an unambiguous row. Never guess from a name, URL, SKU, or vendor.
type InvoiceLine = {
  sourceId?: string | null;
  materialId?: string | null;
  productId?: string | null;
  selected?: boolean;
  name?: string | null;
  room?: string | null;
};
type ProcurementSource = {
  id: string;
  material?: { id?: string | null } | null;
  room_product?: { product?: { id: string } | null } | null;
};

export function reconcileInvoiceProducts(
  lines: readonly (InvoiceLine | null)[],
  items: readonly ProcurementSource[],
) {
  const aliases = new Map<string, Set<ProcurementSource>>();
  for (const item of items) {
    for (const id of [item.id, item.material?.id]) {
      if (id) {
        const matches = aliases.get(id) ?? new Set<ProcurementSource>();
        matches.add(item);
        aliases.set(id, matches);
      }
    }
  }
  const matchedIds = new Set<string>();
  const issues: { key: string; name: string; room: string }[] = [];
  lines.forEach((line, index) => {
    if (!line || line.selected === false) return;
    const matches = new Set<ProcurementSource>();
    for (const id of [line.sourceId, line.materialId]) {
      if (id) for (const match of aliases.get(id) ?? []) matches.add(match);
    }
    const item = matches.size === 1 ? [...matches][0] : undefined;
    if (!item || !line.productId || item.room_product?.product?.id !== line.productId || matchedIds.has(item.id)) {
      issues.push({ key: String(index), name: line.name || "Unnamed product", room: line.room || "" });
    } else {
      matchedIds.add(item.id);
    }
  });
  return { matchedIds, issues };
}

export function unlinkedInvoiceProducts(
  lines: readonly (InvoiceLine | null)[],
  items: readonly ProcurementSource[],
) {
  return reconcileInvoiceProducts(lines, items).issues;
}

export function assertInvoiceProductsLinked(
  lines: readonly (InvoiceLine | null)[],
  items: readonly ProcurementSource[],
) {
  const missing = unlinkedInvoiceProducts(lines, items);
  if (missing.length) {
    throw new Error("Connect these invoice products to Procurement before continuing: " +
      missing.map(line => line.room ? `${line.name} (${line.room})` : line.name).join(", "));
  }
}
