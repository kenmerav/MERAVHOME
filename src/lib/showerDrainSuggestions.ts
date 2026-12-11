export function showerFaucetLabel(label: string) {
  return /\bshower\b.*\b(faucet|trim|system|set|kit|package)\b|\b(faucet|trim)\b.*\bshower\b/i.test(
    label,
  );
}

export function productWebLink(link?: string | null) {
  try {
    const url = new URL(link?.trim() ?? "");
    return /^https?:$/.test(url.protocol) &&
      url.hostname.includes(".") &&
      !url.username &&
      !url.password
      ? url.href
      : "";
  } catch {
    return "";
  }
}

type DrainProduct = {
  name: string;
  finish: string | null;
  vendor: string | null;
  subcategory: string | null;
  product_url: string | null;
};
const norm = (text?: string | null) =>
  (text || "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

export function matchingShowerDrains<T extends DrainProduct>(
  products: T[],
  finish?: string | null,
  vendor?: string | null,
) {
  const target = norm(finish);
  if (!target || /^(unknown|tbd|unspecified|n a|polished|brushed|satin|matte)$/.test(target))
    return [];
  return products
    .filter(
      (p) =>
        productWebLink(p.product_url) &&
        /\b(?:shower|linear|tile[ -]?in)\s+drain\b/i.test(p.name + " " + (p.subcategory || "")) &&
        !/\b(?:cleaner|cleaning|hair catcher|removal tool)\b/i.test(p.name) &&
        norm(p.finish) === target,
    )
    .sort(
      (a, b) =>
        Number(Boolean(vendor) && norm(b.vendor) === norm(vendor)) -
          Number(Boolean(vendor) && norm(a.vendor) === norm(vendor)) ||
        a.name.localeCompare(b.name),
    )
    .slice(0, 5);
}
