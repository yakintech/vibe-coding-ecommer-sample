import { beforeEach, describe, expect, it, vi } from "vitest";

const { connectDB, findOne, lean, aggregate } = vi.hoisted(() => ({
  connectDB: vi.fn(),
  findOne: vi.fn(),
  lean: vi.fn(),
  aggregate: vi.fn(),
}));

vi.mock("@/lib/db/connect", () => ({ connectDB }));
vi.mock("@/lib/db/models/product", () => ({ ProductModel: { findOne, aggregate } }));

import type { Category } from "@/lib/catalog";
import {
  CATEGORY_LISTING_LIMIT,
  categoryListingPipeline,
  getActiveProductBySlug,
  listActiveProductsByCategory,
  toProductDetail,
  toProductSummary,
  type ProductDetailSource,
  type ProductSummarySource,
} from "./product";
import type { ProductSort } from "@/lib/validators/product";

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

const summarySource: ProductSummarySource = {
  _id: { toString: () => "65f000000000000000000002" },
  name: "Çizgili Çorap",
  slug: "cizgili-corap",
  category: "socks",
  images: ["https://cdn.example.test/a.jpg", "https://cdn.example.test/b.jpg"],
  basePrice: 19990,
  variants: [
    { stock: 0, price: 14990 },
    { stock: 4 },
  ],
};

describe("toProductSummary", () => {
  it("returns a plain card object with a string id and only the card fields", () => {
    const summary = toProductSummary(summarySource);
    expect(summary).toEqual({
      id: "65f000000000000000000002",
      name: "Çizgili Çorap",
      slug: "cizgili-corap",
      category: "socks",
      image: "https://cdn.example.test/a.jpg",
      priceFrom: 14990,
      inStock: true,
    });
    expect(typeof summary.id).toBe("string");
    expect(structuredClone(summary)).toEqual(summary);
  });

  it("uses null as the image when the product has none", () => {
    expect(toProductSummary({ ...summarySource, images: [] }).image).toBeNull();
  });

  it("takes the base price for a product without variants and marks it out of stock", () => {
    const summary = toProductSummary({ ...summarySource, variants: [] });
    expect(summary.priceFrom).toBe(19990);
    expect(summary.inStock).toBe(false);
  });

  it("keeps a variant price of zero instead of falling back to the base price", () => {
    const summary = toProductSummary({
      ...summarySource,
      variants: [{ stock: 1, price: 0 }, { stock: 1 }],
    });
    expect(summary.priceFrom).toBe(0);
  });

  it.each([
    ["missing", { stock: 1 }],
    ["null", { stock: 1, price: null }],
  ])("falls back to the base price when the variant price is %s", (_label, variant) => {
    expect(toProductSummary({ ...summarySource, variants: [variant] }).priceFrom).toBe(19990);
  });

  it("ignores the base price when every variant overrides it with a higher price", () => {
    const summary = toProductSummary({
      ...summarySource,
      variants: [
        { stock: 1, price: 24990 },
        { stock: 1, price: 22990 },
      ],
    });
    expect(summary.priceFrom).toBe(22990);
  });

  it("is in stock when a single variant has one item left", () => {
    const summary = toProductSummary({
      ...summarySource,
      variants: [{ stock: 0 }, { stock: 1 }],
    });
    expect(summary.inStock).toBe(true);
  });

  it("is out of stock when every variant has zero stock", () => {
    const summary = toProductSummary({
      ...summarySource,
      variants: [{ stock: 0 }, { stock: 0, price: 9990 }],
    });
    expect(summary.inStock).toBe(false);
  });
});

/*
 * A tiny evaluator for the aggregation stages and expression operators the
 * category listing uses. It runs the pipeline the service builds against
 * in-memory documents, so the tests check what the stages do rather than how
 * they are spelled. An operator it does not know throws, so a new operator
 * fails loudly instead of being silently ignored.
 */
type Doc = Record<string, unknown>;

function getPath(value: unknown, path: string[]): unknown {
  let current = value;
  for (const key of path) {
    if (current === null || typeof current !== "object") return undefined;
    current = (current as Doc)[key];
  }
  return current;
}

function evalExpr(expr: unknown, doc: Doc, vars: Doc = {}): unknown {
  if (typeof expr === "string" && expr.startsWith("$$")) {
    const [name, ...path] = expr.slice(2).split(".");
    return getPath(vars[name], path);
  }
  if (typeof expr === "string" && expr.startsWith("$")) {
    return getPath(doc, expr.slice(1).split("."));
  }
  if (Array.isArray(expr)) return expr.map((item) => evalExpr(item, doc, vars));
  if (expr === null || typeof expr !== "object") return expr;

  const entries = Object.entries(expr);
  if (entries.length !== 1 || !entries[0][0].startsWith("$")) {
    throw new Error(`unsupported expression ${JSON.stringify(expr)}`);
  }
  const [op, arg] = entries[0];
  switch (op) {
    case "$cond": {
      const cond = arg as { if: unknown; then: unknown; else: unknown };
      return evalExpr(cond.if, doc, vars)
        ? evalExpr(cond.then, doc, vars)
        : evalExpr(cond.else, doc, vars);
    }
    case "$gt": {
      const [left, right] = evalExpr(arg, doc, vars) as number[];
      return left > right;
    }
    case "$size": {
      const value = evalExpr(arg, doc, vars);
      if (!Array.isArray(value)) throw new Error("$size needs an array");
      return value.length;
    }
    case "$ifNull": {
      const [first, fallback] = arg as unknown[];
      return evalExpr(first, doc, vars) ?? evalExpr(fallback, doc, vars);
    }
    case "$min": {
      const value = evalExpr(arg, doc, vars);
      const numbers = (Array.isArray(value) ? value : [value]).filter(
        (item): item is number => typeof item === "number",
      );
      return numbers.length > 0 ? Math.min(...numbers) : null;
    }
    case "$map": {
      const map = arg as { input: unknown; as: string; in: unknown };
      const input = evalExpr(map.input, doc, vars);
      if (!Array.isArray(input)) return null;
      return input.map((item) => evalExpr(map.in, doc, { ...vars, [map.as]: item }));
    }
    case "$slice": {
      const [array, count] = evalExpr(arg, doc, vars) as [unknown[], number];
      return Array.isArray(array) ? array.slice(0, count) : null;
    }
    default:
      throw new Error(`unsupported operator ${op}`);
  }
}

function comparable(value: unknown): unknown {
  return value instanceof Date ? value.getTime() : value;
}

function project(doc: Doc, spec: Doc): Doc {
  const out: Doc = { _id: doc._id };
  const nested: Record<string, string[]> = {};
  for (const [field, rule] of Object.entries(spec)) {
    if (field.includes(".")) {
      const [parent, child] = field.split(".");
      (nested[parent] ??= []).push(child);
    } else if (rule === 1) {
      if (field in doc) out[field] = doc[field];
    } else {
      out[field] = evalExpr(rule, doc);
    }
  }
  for (const [parent, children] of Object.entries(nested)) {
    const value = doc[parent];
    if (!Array.isArray(value)) continue;
    out[parent] = value.map((item: Doc) =>
      Object.fromEntries(children.filter((child) => child in item).map((child) => [child, item[child]])),
    );
  }
  return out;
}

function runPipeline(docs: Doc[], stages: readonly object[]): Doc[] {
  let current = docs.map((doc) => ({ ...doc }));
  for (const stage of stages) {
    const [name, spec] = Object.entries(stage)[0];
    switch (name) {
      case "$match":
        current = current.filter((doc) =>
          Object.entries(spec as Doc).every(([field, value]) => {
            if (value !== null && typeof value === "object") {
              throw new Error(`$match holds a non-primitive value for ${field}`);
            }
            return doc[field] === value;
          }),
        );
        break;
      case "$addFields":
        current = current.map((doc) => {
          const added = Object.fromEntries(
            Object.entries(spec as Doc).map(([field, expr]) => [field, evalExpr(expr, doc)]),
          );
          return { ...doc, ...added };
        });
        break;
      case "$sort": {
        const keys = Object.entries(spec as Record<string, 1 | -1>);
        current = [...current].sort((a, b) => {
          for (const [field, direction] of keys) {
            const left = comparable(a[field]) as number | string;
            const right = comparable(b[field]) as number | string;
            if (left < right) return -direction;
            if (left > right) return direction;
          }
          return 0;
        });
        break;
      }
      case "$limit":
        current = current.slice(0, spec as number);
        break;
      case "$project":
        current = current.map((doc) => project(doc, spec as Doc));
        break;
      default:
        throw new Error(`unsupported stage ${name}`);
    }
  }
  return current;
}

let idCounter = 0;

/** A stored product as MongoDB would hold it, with fields the card must not expose. */
function storedProduct(overrides: Doc & { category?: Category } = {}): Doc {
  idCounter += 1;
  const id = `65f0000000000000000${String(idCounter).padStart(5, "0")}`;
  return {
    _id: id,
    name: `Ürün ${idCounter}`,
    slug: `urun-${idCounter}`,
    category: "tshirt",
    description: "İç açıklama",
    images: [],
    basePrice: 29990,
    variants: [{ sku: `SKU-${idCounter}`, color: "Siyah", size: "M", stock: 3 }],
    isActive: true,
    createdAt: new Date(Date.UTC(2026, 0, 1) + idCounter * 60_000),
    ...overrides,
  };
}

function useDatabase(docs: Doc[]) {
  aggregate.mockImplementation(async (stages: object[]) => runPipeline(docs, stages));
}

describe("categoryListingPipeline", () => {
  it.each([
    ["tshirt", "newest"],
    ["socks", "price-asc"],
    ["socks", "price-desc"],
  ] as const)("matches only active %s products with primitive values (%s)", (category, sort) => {
    const [first] = categoryListingPipeline({ category, sort });
    expect(first).toEqual({ $match: { category, isActive: true } });
  });

  it.each([
    ["newest", { createdAt: -1, _id: -1 }],
    ["price-asc", { priceFrom: 1, createdAt: -1, _id: -1 }],
    ["price-desc", { priceFrom: -1, createdAt: -1, _id: -1 }],
  ] as const)("sorts %s with a deterministic tie-break", (sort, expected) => {
    const stages = categoryListingPipeline({ category: "tshirt", sort });
    expect(stages).toContainEqual({ $sort: expected });
  });

  it.each(["newest", "price-asc", "price-desc"] as const)(
    "sorts before it limits, and limits to the server cap (%s)",
    (sort) => {
      const names = categoryListingPipeline({ category: "tshirt", sort }).map(
        (stage) => Object.keys(stage)[0],
      );
      expect(names.indexOf("$match")).toBe(0);
      expect(names.indexOf("$sort")).toBeGreaterThan(names.indexOf("$addFields"));
      expect(names.indexOf("$limit")).toBeGreaterThan(names.indexOf("$sort"));
      expect(categoryListingPipeline({ category: "tshirt", sort })).toContainEqual({
        $limit: CATEGORY_LISTING_LIMIT,
      });
    },
  );

  it("computes the same priceFrom in the database as the card shows", () => {
    const docs = [
      storedProduct({ basePrice: 19990, variants: [] }),
      storedProduct({ basePrice: 19990 }),
      storedProduct({ basePrice: 19990, variants: [{ stock: 1, price: 0 }, { stock: 1 }] }),
      storedProduct({ basePrice: 19990, variants: [{ stock: 1, price: null }] }),
      storedProduct({ basePrice: 19990, variants: [{ stock: 1, price: 24990 }, { stock: 0, price: 21990 }] }),
      storedProduct({ basePrice: 19990, variants: [{ stock: 1, price: 14990 }, { stock: 1 }] }),
    ];
    const stages = categoryListingPipeline({ category: "tshirt", sort: "newest" });
    const addFields = stages.filter((stage) => "$match" in stage || "$addFields" in stage);

    const computed = runPipeline(docs, addFields).map((doc) => doc.priceFrom);
    const shown = docs.map(
      (doc) => toProductSummary(doc as unknown as ProductSummarySource).priceFrom,
    );

    expect(computed).toEqual([19990, 19990, 0, 19990, 21990, 14990]);
    expect(computed).toEqual(shown);
  });
});

describe("listActiveProductsByCategory", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    idCounter = 0;
  });

  it("returns only active products of the requested category, newest first by default", async () => {
    const oldShirt = storedProduct({ name: "Eski Tişört" });
    const socks = storedProduct({ name: "Çorap", category: "socks" });
    const inactiveShirt = storedProduct({ name: "Pasif Tişört", isActive: false });
    const newShirt = storedProduct({ name: "Yeni Tişört" });
    useDatabase([oldShirt, socks, inactiveShirt, newShirt]);

    const list = await listActiveProductsByCategory("tshirt");

    expect(connectDB).toHaveBeenCalledOnce();
    expect(aggregate).toHaveBeenCalledOnce();
    expect(aggregate).toHaveBeenCalledWith(
      categoryListingPipeline({ category: "tshirt", sort: "newest" }),
    );
    expect(list.map((product) => product.name)).toEqual(["Yeni Tişört", "Eski Tişört"]);
  });

  it("lists only active socks for the socks category", async () => {
    useDatabase([
      storedProduct({ name: "Tişört" }),
      storedProduct({ name: "Çorap A", category: "socks", variants: [{ size: "36-40", stock: 2 }] }),
      storedProduct({ name: "Pasif Çorap", category: "socks", isActive: false }),
      storedProduct({ name: "Çorap B", category: "socks", variants: [{ size: "41-45", stock: 0 }] }),
    ]);

    const list = await listActiveProductsByCategory("socks");

    expect(list.map((product) => [product.name, product.category, product.inStock])).toEqual([
      ["Çorap B", "socks", false],
      ["Çorap A", "socks", true],
    ]);
  });

  it.each([
    ["price-asc", ["Sıfır", "İndirimli", "Taban", "Pahalı"]],
    ["price-desc", ["Pahalı", "Taban", "İndirimli", "Sıfır"]],
  ] as const)("sorts by the price the card shows (%s)", async (sort, expected) => {
    useDatabase([
      storedProduct({ name: "Taban", basePrice: 19990, variants: [{ stock: 1, price: null }] }),
      storedProduct({ name: "Pahalı", basePrice: 9990, variants: [{ stock: 1, price: 49990 }] }),
      storedProduct({ name: "Sıfır", basePrice: 39990, variants: [{ stock: 1, price: 0 }, { stock: 1 }] }),
      storedProduct({ name: "İndirimli", basePrice: 39990, variants: [{ stock: 1 }, { stock: 0, price: 14990 }] }),
    ]);

    const list = await listActiveProductsByCategory("tshirt", sort);

    expect(list.map((product) => product.name)).toEqual(expected);
    expect(list.find((product) => product.name === "Sıfır")?.priceFrom).toBe(0);
    expect(list.find((product) => product.name === "Taban")?.priceFrom).toBe(19990);
  });

  it("sorts a product without variants by its base price", async () => {
    useDatabase([
      storedProduct({ name: "Varyantlı", basePrice: 9990, variants: [{ stock: 1, price: 29990 }] }),
      storedProduct({ name: "Varyantsız", basePrice: 19990, variants: [] }),
    ]);

    const list = await listActiveProductsByCategory("tshirt", "price-asc");

    expect(list.map((product) => [product.name, product.priceFrom, product.inStock])).toEqual([
      ["Varyantsız", 19990, false],
      ["Varyantlı", 29990, true],
    ]);
  });

  it("breaks price ties newest first", async () => {
    useDatabase([
      storedProduct({ name: "Eski" }),
      storedProduct({ name: "Yeni" }),
    ]);

    const list = await listActiveProductsByCategory("tshirt", "price-asc");

    expect(list.map((product) => product.name)).toEqual(["Yeni", "Eski"]);
  });

  it("applies the limit after sorting, so the cheapest product is not cut off", async () => {
    const cheapest = storedProduct({ name: "En ucuz", basePrice: 990, variants: [] });
    const others = Array.from({ length: CATEGORY_LISTING_LIMIT }, () =>
      storedProduct({ basePrice: 29990 }),
    );
    useDatabase([cheapest, ...others]);

    const ascending = await listActiveProductsByCategory("tshirt", "price-asc");
    const newest = await listActiveProductsByCategory("tshirt", "newest");

    expect(ascending).toHaveLength(CATEGORY_LISTING_LIMIT);
    expect(ascending[0].name).toBe("En ucuz");
    expect(newest).toHaveLength(CATEGORY_LISTING_LIMIT);
    expect(newest.map((product) => product.name)).not.toContain("En ucuz");
  });

  it("returns exactly the limit when there are that many products", async () => {
    useDatabase(Array.from({ length: CATEGORY_LISTING_LIMIT }, () => storedProduct()));
    expect(await listActiveProductsByCategory("tshirt")).toHaveLength(CATEGORY_LISTING_LIMIT);
  });

  it("returns plain card DTOs without stock counts, descriptions or internal fields", async () => {
    useDatabase([
      storedProduct({
        name: "Görselli",
        images: ["https://cdn.example.test/1.jpg", "https://cdn.example.test/2.jpg"],
        variants: [{ sku: "X", color: "Mavi", size: "L", stock: 7, price: 25990 }],
      }),
    ]);

    const [card] = await listActiveProductsByCategory("tshirt");

    expect(card).toEqual({
      id: "65f000000000000000000001",
      name: "Görselli",
      slug: "urun-1",
      category: "tshirt",
      image: "https://cdn.example.test/1.jpg",
      priceFrom: 25990,
      inStock: true,
    });
    expect(typeof card.id).toBe("string");
    expect(structuredClone(card)).toEqual(card);
  });

  it("gives a null image when the product has no images", async () => {
    useDatabase([storedProduct({ images: [] })]);
    const [card] = await listActiveProductsByCategory("tshirt");
    expect(card.image).toBeNull();
  });

  it("returns an empty list when the category has no active products", async () => {
    useDatabase([storedProduct({ category: "socks" }), storedProduct({ isActive: false })]);
    expect(await listActiveProductsByCategory("tshirt")).toEqual([]);
    expect(connectDB).toHaveBeenCalledOnce();
  });

  it.each([
    ["an unknown category", "hats", "newest"],
    ["the URL word as category", "tisort", "newest"],
    ["an uppercase category", "TSHIRT", "newest"],
    ["__proto__ as category", "__proto__", "newest"],
    ["an operator object as category", { $ne: null }, "newest"],
    ["an unknown sort", "tshirt", "popular"],
    ["the URL word as sort", "tshirt", "fiyat-artan"],
    ["an operator object as sort", "tshirt", { $ne: null }],
    ["a raw sort spec as sort", "socks", { basePrice: -1 }],
    ["null as sort", "socks", null],
  ])("returns an empty list without touching the database for %s", async (_label, category, sort) => {
    const list = await listActiveProductsByCategory(
      category as unknown as Category,
      sort as unknown as ProductSort,
    );
    expect(list).toEqual([]);
    expect(connectDB).not.toHaveBeenCalled();
    expect(aggregate).not.toHaveBeenCalled();
  });
});
