import { expect, it } from "vitest";
import {
  matchingShowerDrains,
  productWebLink,
  showerFaucetLabel,
} from "../src/lib/showerDrainSuggestions";

it("recognizes the board label and waits for a usable product link", () => {
  expect(showerFaucetLabel("Primary shower faucet")).toBe(true);
  expect(showerFaucetLabel("Kitchen faucet")).toBe(false);
  for (const link of ["", "https://", "javascript:alert(1)"]) expect(productWebLink(link)).toBe("");
  expect(productWebLink("https://vendor.example/trim?finish=2")).toBe(
    "https://vendor.example/trim?finish=2",
  );
});
it("returns linked shower drains in the selected finish, preferring the faucet vendor", () => {
  const base = {
    name: "Linear drain",
    finish: "Satin brass",
    subcategory: null,
    vendor: "A",
    product_url: "https://vendor.example/drain",
  };
  const other = { ...base, vendor: "B" };
  const products = [
    other,
    base,
    { ...base, name: "Sink drain" },
    { ...base, finish: "Polished brass" },
    { ...base, product_url: null },
  ];
  expect(matchingShowerDrains(products, "Satin Brass", "A")).toEqual([base, other]);
  expect(matchingShowerDrains(products, undefined)).toEqual([]);
});
