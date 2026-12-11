import { useQuery } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { normalizeSupabaseImageUrl } from "@/lib/local-assets";
import { firstProductPrice } from "@/lib/productPricing";
import { db, type Product } from "@/lib/db";
import { scrapeProductUrl } from "@/lib/productScrape";
import { matchingShowerDrains } from "@/lib/showerDrainSuggestions";

export function ShowerDrainSuggestions({
  url,
  selectedFinish,
  onAdd,
}: {
  onAdd: (product: Product) => void;
  url: string;
  selectedFinish?: string | null;
}) {
  const catalog = useQuery({
    queryKey: ["linked-faucet", url],
    queryFn: () => db.findProductByUrl(url),
  });
  const exact = catalog.data;
  const drains = useQuery({
    queryKey: ["catalog", "drain"],
    queryFn: async () => (await db.listCatalog("drain")) ?? [],
  });
  const lookup = useQuery({
    queryKey: ["board-faucet-details", url],
    queryFn: () => scrapeProductUrl(url, fetch, { maxAttempts: 1 }),
    enabled: !catalog.isPending && !exact?.finish,
    retry: false,
    staleTime: 600_000,
  });
  const details = lookup.data;
  const finish =
    selectedFinish ||
    exact?.finish ||
    (!details?.variant_unresolved && (details?.finish || details?.color)) ||
    "";
  const vendor = exact?.vendor || details?.manufacturer || details?.vendor;
  const search = [vendor, finish, "shower drain"].filter(Boolean).join(" ");
  const matches = matchingShowerDrains(drains.data || [], finish, vendor);
  return (
    <section className="space-y-2 border-t pt-3 text-sm">
      <h3 className="font-semibold">Shower drain suggestions</h3>
      <a className="underline" href={url} target="_blank" rel="noreferrer">
        {exact?.name || details?.name || "View linked shower faucet"}
      </a>
      {drains.isPending || (!finish && (catalog.isPending || lookup.isFetching)) ? (
        <p>Checking the linked faucet’s finish…</p>
      ) : matches.length ? (
        <>
          <ul className="divide-y divide-border overflow-hidden rounded-md border border-border">
            {matches.map((product) => (
              <li
                key={product.id}
                className="grid grid-cols-[3.5rem_minmax(0,1fr)_auto] items-center gap-3 p-3 sm:grid-cols-[4rem_minmax(0,1fr)_auto]"
              >
                <div className="flex aspect-square items-center justify-center overflow-hidden rounded bg-white">
                  {product.image_url ? (
                    <img
                      src={normalizeSupabaseImageUrl(product.image_url)}
                      alt={product.name}
                      loading="lazy"
                      decoding="async"
                      className="h-full w-full object-contain"
                    />
                  ) : (
                    <span className="text-center text-xs text-muted-foreground">No image</span>
                  )}
                </div>
                <div className="min-w-0">
                  <a
                    className="font-medium leading-tight hover:underline"
                    href={product.product_url!}
                    target="_blank"
                    rel="noreferrer"
                  >
                    {product.name}
                  </a>
                  <p className="mt-1 text-xs text-muted-foreground">{product.finish}</p>
                  <p className="mt-1 font-semibold tabular-nums">
                    {firstProductPrice(product.price, product.retail_price) || "Price unavailable"}
                  </p>
                </div>
                <Button
                  type="button"
                  size="sm"
                  aria-label={`Add ${product.name}`}
                  onClick={() => onAdd(product)}
                >
                  Add
                </Button>
              </li>
            ))}
          </ul>
        </>
      ) : (
        <p>
          {finish
            ? "No catalog shower drain matched the faucet finish (" + finish + ")."
            : "The faucet finish is unconfirmed. Choose its exact finish on the board to match catalog drains."}
        </p>
      )}
      {(vendor || finish) && (
        <a
          className="block underline"
          target="_blank"
          rel="noreferrer"
          href={"https://www.google.com/search?q=" + encodeURIComponent(search)}
        >
          Search for {search}
        </a>
      )}
    </section>
  );
}
