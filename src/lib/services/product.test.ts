import { beforeEach, describe, expect, it, vi } from "vitest";

const { connectDB, findOne, lean } = vi.hoisted(() => ({
  connectDB: vi.fn(),
  findOne: vi.fn(),
  lean: vi.fn(),
}));

vi.mock("@/lib/db/connect", () => ({ connectDB }));
vi.mock("@/lib/db/models/product", () => ({ ProductModel: { findOne } }));

import {
  getActiveProductBySlug,
  toProductDetail,
  type ProductDetailSource,
} from "./product";

const stored: ProductDetailSource = {
  _id: { toString: () => "65f000000000000000000001" },
  name: "Basic Tişört",
  slug: "basic-tisort",
  category: "tshirt",
  description: "%100 pamuk.",
  images: [],
  basePrice: 34990,
  variants: [
    { sku: "TS-BLK-L", color: "Siyah", size: "L", stock: 0 },
    { sku: "TS-WHT-M", color: "Beyaz", size: "M", stock: 3, price: 29990 },
    { sku: "TS-BLK-S", color: "Siyah", size: "S", stock: 5 },
  ],
};

describe("toProductDetail", () => {
  it("returns a plain object with a string id", () => {
    const detail = toProductDetail(stored);
    expect(detail.id).toBe("65f000000000000000000001");
    expect(structuredClone(detail)).toEqual(detail);
  });

  it("uses the variant price when set and the base price otherwise", () => {
    const { variants } = toProductDetail(stored);
    expect(variants.find((variant) => variant.sku === "TS-WHT-M")?.price).toBe(29990);
    expect(variants.find((variant) => variant.sku === "TS-BLK-S")?.price).toBe(34990);
  });

  it("falls back to the base price when the variant price is null", () => {
    const { variants } = toProductDetail({
      ...stored,
      variants: [{ sku: "TS-BLK-S", color: "Siyah", size: "S", stock: 1, price: null }],
    });
    expect(variants[0].price).toBe(34990);
  });

  it("keeps a variant price of zero instead of falling back to the base price", () => {
    const detail = toProductDetail({
      ...stored,
      variants: [
        { sku: "TS-BLK-S", color: "Siyah", size: "S", stock: 1, price: 0 },
        { sku: "TS-BLK-M", color: "Siyah", size: "M", stock: 1 },
      ],
    });
    expect(detail.variants.find((variant) => variant.sku === "TS-BLK-S")?.price).toBe(0);
    expect(detail.priceFrom).toBe(0);
  });

  it("reports stock as a boolean and does not expose the count", () => {
    const { variants } = toProductDetail(stored);
    expect(variants.find((variant) => variant.sku === "TS-BLK-L")?.inStock).toBe(false);
    expect(variants.find((variant) => variant.sku === "TS-BLK-S")?.inStock).toBe(true);
    expect(Object.keys(variants[0]).sort()).toEqual(["color", "inStock", "price", "size", "sku"]);
  });

  it("groups variants by color in first-seen order and sorts sizes in catalog order", () => {
    const { variants } = toProductDetail(stored);
    expect(variants.map((variant) => variant.sku)).toEqual(["TS-BLK-S", "TS-BLK-L", "TS-WHT-M"]);
  });

  it("takes the lowest variant price as priceFrom", () => {
    expect(toProductDetail(stored).priceFrom).toBe(29990);
  });

  it("ignores the base price in priceFrom when every variant overrides it", () => {
    const detail = toProductDetail({
      ...stored,
      variants: [
        { sku: "TS-BLK-S", color: "Siyah", size: "S", stock: 1, price: 39990 },
        { sku: "TS-BLK-M", color: "Siyah", size: "M", stock: 1, price: 44990 },
      ],
    });
    expect(detail.priceFrom).toBe(39990);
  });

  it("handles a product without variants", () => {
    const detail = toProductDetail({ ...stored, variants: [] });
    expect(detail.variants).toEqual([]);
    expect(detail.priceFrom).toBe(34990);
    expect(detail.inStock).toBe(false);
  });

  it("is out of stock when no variant has stock", () => {
    const detail = toProductDetail({
      ...stored,
      variants: [{ sku: "TS-BLK-S", color: "Siyah", size: "S", stock: 0 }],
    });
    expect(detail.inStock).toBe(false);
  });
});

describe("getActiveProductBySlug", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    findOne.mockReturnValue({ lean });
  });

  it("looks up the slug among active products only", async () => {
    lean.mockResolvedValue(stored);

    const detail = await getActiveProductBySlug("basic-tisort");

    expect(connectDB).toHaveBeenCalledOnce();
    expect(findOne).toHaveBeenCalledWith({ slug: "basic-tisort", isActive: true });
    expect(detail?.name).toBe("Basic Tişört");
  });

  it("returns null when no active product matches", async () => {
    lean.mockResolvedValue(null);

    expect(await getActiveProductBySlug("yok-boyle-urun")).toBeNull();
  });

  it.each([
    ["an empty string", ""],
    ["uppercase letters", "Basic-Tisort"],
    ["a path separator", "basic/tisort"],
    ["an overlong slug", "a".repeat(121)],
    ["a query operator object", { $ne: null }],
  ])("returns null without querying for %s", async (_label, slug) => {
    expect(await getActiveProductBySlug(slug as string)).toBeNull();
    expect(connectDB).not.toHaveBeenCalled();
    expect(findOne).not.toHaveBeenCalled();
  });
});
