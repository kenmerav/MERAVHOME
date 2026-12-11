import { createElement } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import { ShowerDrainSuggestions } from "@/components/ShowerDrainSuggestions";

vi.mock("@/lib/db", () => ({ db: {} }));

it("shows the image, catalog price and product-specific Add action for each finish match", () => {
  const query = new QueryClient();
  const url = "https://example.com/faucet";
  query.setQueryData(["linked-faucet", url], { name: "Faucet", finish: "Champagne Bronze" });
  query.setQueryData(
    ["catalog", "drain"],
    [
      {
        id: "drain",
        name: "Round Shower Drain",
        finish: "Champagne Bronze",
        price: "$109.90",
        image_url: "https://example.com/drain.jpg",
        product_url: "https://example.com/drain",
      },
    ],
  );
  const html = renderToStaticMarkup(
    createElement(
      QueryClientProvider,
      { client: query },
      createElement(ShowerDrainSuggestions, { url, onAdd: () => {} }),
    ),
  );
  expect(html).toContain('src="https://example.com/drain.jpg"');
  expect(html).toContain("$109.90");
  expect(html).toContain('aria-label="Add Round Shower Drain"');
});
