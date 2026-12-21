import { describe, expect, it } from "vitest";
import type { ProductVariantDetail } from "@/lib/services/product";
import {
  describeSelection,
  initialSelection,
  selectColor,
  selectSize,
} from "./variant-selection";

function variant(
  color: string,
  size: string,
  overrides: Partial<ProductVariantDetail> = {},
): ProductVariantDetail {
  return {
    sku: `${color}-${size}`.toUpperCase(),
    color,
    size,
    price: 34990,
    inStock: true,
    ...overrides,
  };
}

const variants = [
  variant("Siyah", "S"),
  variant("Siyah", "M", { inStock: false }),
  variant("Beyaz", "M"),
  variant("Beyaz", "L", { price: 39990 }),
];

describe("initialSelection", () => {
  it("starts on the first color with no size chosen", () => {
    expect(initialSelection(variants)).toEqual({ color: "Siyah", sku: null });
  });

  it("skips a color that is entirely sold out", () => {
    const soldOutFirst = [
      variant("Siyah", "S", { inStock: false }),
      variant("Siyah", "M", { inStock: false }),
      variant("Beyaz", "M"),
    ];
    expect(initialSelection(soldOutFirst).color).toBe("Beyaz");
  });

  it("falls back to the first color when nothing is in stock", () => {
    const allSoldOut = [
      variant("Siyah", "S", { inStock: false }),
      variant("Beyaz", "M", { inStock: false }),
    ];
    expect(initialSelection(allSoldOut)).toEqual({ color: "Siyah", sku: null });
  });

  it("selects nothing for a product without variants", () => {
    expect(initialSelection([])).toEqual({ color: null, sku: null });
  });
});

describe("selectSize", () => {
  it("selects a variant of the current color", () => {
    const selection = selectSize(variants, { color: "Siyah", sku: null }, "SIYAH-M");
    expect(selection).toEqual({ color: "Siyah", sku: "SIYAH-M" });
  });

  it("ignores a SKU that belongs to another color", () => {
    const before = { color: "Siyah", sku: "SIYAH-S" };
    expect(selectSize(variants, before, "BEYAZ-L")).toEqual(before);
  });

  it("ignores an unknown SKU", () => {
    const before = { color: "Siyah", sku: null };
    expect(selectSize(variants, before, "YOK")).toEqual(before);
  });
});

describe("selectColor", () => {
  it("keeps the chosen size when the new color also comes in it", () => {
    const selection = selectColor(variants, { color: "Siyah", sku: "SIYAH-M" }, "Beyaz");
    expect(selection).toEqual({ color: "Beyaz", sku: "BEYAZ-M" });
  });

  it("clears the size when the new color does not come in it", () => {
    const selection = selectColor(variants, { color: "Siyah", sku: "SIYAH-S" }, "Beyaz");
    expect(selection).toEqual({ color: "Beyaz", sku: null });
  });

  it("leaves the size empty when none was chosen", () => {
    const selection = selectColor(variants, { color: "Siyah", sku: null }, "Beyaz");
    expect(selection).toEqual({ color: "Beyaz", sku: null });
  });

  it("ignores a color the product does not have", () => {
    const before = { color: "Siyah", sku: "SIYAH-S" };
    expect(selectColor(variants, before, "Mor")).toEqual(before);
  });
});

describe("describeSelection", () => {
  it("lists each color once, in first-seen order", () => {
    const view = describeSelection(variants, 34990, { color: "Siyah", sku: null });
    expect(view.colors).toEqual(["Siyah", "Beyaz"]);
  });

  it("offers only the sizes of the selected color", () => {
    const view = describeSelection(variants, 34990, { color: "Beyaz", sku: null });
    expect(view.sizes.map((size) => size.sku)).toEqual(["BEYAZ-M", "BEYAZ-L"]);
  });

  it("shows the starting price and unknown stock until a size is chosen", () => {
    const view = describeSelection(variants, 34990, { color: "Siyah", sku: null });
    expect(view.selected).toBeNull();
    expect(view.price).toBe(34990);
    expect(view.isStartingPrice).toBe(true);
    expect(view.stock).toBe("unknown");
  });

  it("does not call the price a starting price when every variant costs the same", () => {
    const samePrice = [variant("Siyah", "S"), variant("Siyah", "M")];
    const view = describeSelection(samePrice, 34990, { color: "Siyah", sku: null });
    expect(view.isStartingPrice).toBe(false);
  });

  it("shows the price and stock of the selected variant", () => {
    const view = describeSelection(variants, 34990, { color: "Beyaz", sku: "BEYAZ-L" });
    expect(view.selected?.sku).toBe("BEYAZ-L");
    expect(view.price).toBe(39990);
    expect(view.isStartingPrice).toBe(false);
    expect(view.stock).toBe("in-stock");
  });

  it("shows a selected variant's price of zero instead of the starting price", () => {
    const withFree = [variant("Siyah", "S", { price: 0 }), variant("Siyah", "M")];
    const view = describeSelection(withFree, 0, { color: "Siyah", sku: "SIYAH-S" });
    expect(view.price).toBe(0);
  });

  it("shows the selected variant's price even when the starting price is lower", () => {
    const view = describeSelection(variants, 29990, { color: "Siyah", sku: "SIYAH-S" });
    expect(view.price).toBe(34990);
  });

  it("reports a selected variant without stock as sold out", () => {
    const view = describeSelection(variants, 34990, { color: "Siyah", sku: "SIYAH-M" });
    expect(view.stock).toBe("sold-out");
  });

  it("treats a SKU from another color as no selection", () => {
    const view = describeSelection(variants, 34990, { color: "Siyah", sku: "BEYAZ-L" });
    expect(view.selected).toBeNull();
    expect(view.price).toBe(34990);
    expect(view.stock).toBe("unknown");
  });

  it("reports a product without variants as sold out at its base price", () => {
    const view = describeSelection([], 34990, { color: null, sku: null });
    expect(view).toEqual({
      colors: [],
      sizes: [],
      selected: null,
      price: 34990,
      isStartingPrice: false,
      stock: "sold-out",
    });
  });
});
