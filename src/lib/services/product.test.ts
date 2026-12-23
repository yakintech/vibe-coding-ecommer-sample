import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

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
  SEARCH_RESULT_LIMIT,
  categoryListingPipeline,
  getActiveProductBySlug,
  listActiveProductsByCategory,
  searchActiveProducts,
  searchProductsPipeline,
  toProductDetail,
  toProductSummary,
  type ProductDetailSource,
  type ProductSummarySource,
} from "./product";
import {
  SEARCH_QUERY_MAX_LENGTH,
  SEARCH_QUERY_MIN_LENGTH,
  type ProductSort,
} from "@/lib/validators/product";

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
              // The only operator allowed is a string $regex with the `i` option;
              // anything else (a leaked `{ $ne: null }`, say) fails loudly.
              const keys = Object.keys(value).sort();
              const { $regex, $options } = value as Doc;
              if (
                keys.join() !== "$options,$regex" ||
                typeof $regex !== "string" ||
                $options !== "i"
              ) {
                throw new Error(`$match holds a non-primitive value for ${field}`);
              }
              return typeof doc[field] === "string" && new RegExp($regex, "i").test(doc[field]);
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

  it("projects only the card fields and the first image", () => {
    const stages = categoryListingPipeline({ category: "socks", sort: "newest" });
    expect(stages.at(-1)).toEqual({
      $project: {
        name: 1,
        slug: 1,
        category: 1,
        images: { $slice: ["$images", 1] },
        basePrice: 1,
        "variants.price": 1,
        "variants.stock": 1,
      },
    });
  });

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

describe("searchProductsPipeline", () => {
  it("matches the escaped text case-insensitively in the name of active products only", () => {
    const [first] = searchProductsPipeline("çorap");
    expect(first).toEqual({
      $match: { isActive: true, name: { $regex: "çorap", $options: "i" } },
    });
  });

  it("puts regex special characters into the filter escaped", () => {
    const [first] = searchProductsPipeline(".*");
    expect(first).toEqual({
      $match: { isActive: true, name: { $regex: "\\.\\*", $options: "i" } },
    });
  });

  it("sorts newest first with an _id tie-break, then limits to the server cap, then projects", () => {
    const stages = searchProductsPipeline("basic");
    expect(stages.map((stage) => Object.keys(stage)[0])).toEqual([
      "$match",
      "$sort",
      "$limit",
      "$project",
    ]);
    expect(stages[1]).toEqual({ $sort: { createdAt: -1, _id: -1 } });
    expect(stages[2]).toEqual({ $limit: SEARCH_RESULT_LIMIT });
  });

  it("projects the same card fields as the category listing", () => {
    const search = searchProductsPipeline("basic").at(-1);
    const listing = categoryListingPipeline({ category: "tshirt", sort: "newest" }).at(-1);
    expect(search).toEqual(listing);
  });
});

describe("searchActiveProducts", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    idCounter = 0;
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("lists active products whose name contains the word, newest first", async () => {
    useDatabase([
      storedProduct({ name: "Siyah Basic Tişört" }),
      storedProduct({ name: "Çizgili Çorap", description: "basic bir çorap" }),
      storedProduct({ name: "Pasif Basic Tişört", isActive: false }),
      storedProduct({ name: "BASIC Çorap", category: "socks", variants: [{ size: "36-40", stock: 2 }] }),
      storedProduct({ name: "Beyaz basic" }),
    ]);

    const list = await searchActiveProducts("basic");

    expect(connectDB).toHaveBeenCalledOnce();
    expect(aggregate).toHaveBeenCalledOnce();
    expect(aggregate).toHaveBeenCalledWith([
      // The i in "basic" also finds the Turkish capital İ.
      { $match: { isActive: true, name: { $regex: "bas[iİ]c", $options: "i" } } },
      { $sort: { createdAt: -1, _id: -1 } },
      { $limit: SEARCH_RESULT_LIMIT },
      {
        $project: {
          name: 1,
          slug: 1,
          category: 1,
          images: { $slice: ["$images", 1] },
          basePrice: 1,
          "variants.price": 1,
          "variants.stock": 1,
        },
      },
    ]);
    expect(list.map((product) => product.name)).toEqual([
      "Beyaz basic",
      "BASIC Çorap",
      "Siyah Basic Tişört",
    ]);
  });

  it("queries with the trimmed text", async () => {
    useDatabase([]);
    await searchActiveProducts("   basic \t");
    expect(aggregate).toHaveBeenCalledWith(searchProductsPipeline("basic"));
  });

  it("does not return every product for .*", async () => {
    useDatabase([
      storedProduct({ name: "Siyah Basic Tişört" }),
      storedProduct({ name: "Çizgili Çorap" }),
    ]);

    expect(await searchActiveProducts(".*")).toEqual([]);
    expect(aggregate).toHaveBeenCalledWith(searchProductsPipeline(".*"));
  });

  it.each([
    ["an opening parenthesis", "((", "Tişört ((Özel)"],
    ["dot star", ".*", "Seri .* Tişört"],
    ["a bracket", "[4", "Çorap [41-45]"],
    ["a backslash", "a\\b", "Tişört a\\b"],
    ["a dollar sign", "$ne", "Kampanya $ne"],
  ])("finds %s as plain text in a name", async (_label, query, name) => {
    useDatabase([storedProduct({ name }), storedProduct({ name: "Siyah Basic Tişört" })]);

    const list = await searchActiveProducts(query);

    expect(list.map((product) => product.name)).toEqual([name]);
  });

  it.each([
    ["İnce", "ince tişört"],
    ["ince", "İNCE TİŞÖRT"],
    ["kırmızı", "KIRMIZI ÇORAP"],
    ["KIRMIZI", "kırmızı çorap"],
  ])("finds Turkish i letters across case: %j finds %j", async (query, name) => {
    useDatabase([storedProduct({ name })]);
    expect((await searchActiveProducts(query)).map((product) => product.name)).toEqual([name]);
  });

  it("returns at most the server cap, keeping the newest", async () => {
    const oldest = storedProduct({ name: "En eski Basic" });
    const others = Array.from({ length: SEARCH_RESULT_LIMIT }, (_, index) =>
      storedProduct({ name: `Basic ${index}` }),
    );
    useDatabase([oldest, ...others]);

    const list = await searchActiveProducts("basic");

    expect(list).toHaveLength(SEARCH_RESULT_LIMIT);
    expect(list.map((product) => product.name)).not.toContain("En eski Basic");
  });

  it("breaks createdAt ties by _id so the order is stable", async () => {
    const createdAt = new Date(Date.UTC(2026, 5, 1));
    useDatabase([
      storedProduct({ name: "Basic A", createdAt }),
      storedProduct({ name: "Basic B", createdAt }),
    ]);

    const list = await searchActiveProducts("basic");

    expect(list.map((product) => product.name)).toEqual(["Basic B", "Basic A"]);
  });

  it("returns plain card DTOs without stock counts, descriptions or internal fields", async () => {
    useDatabase([
      storedProduct({
        name: "Basic Çorap",
        category: "socks",
        images: ["https://cdn.example.test/1.jpg", "https://cdn.example.test/2.jpg"],
        basePrice: 19990,
        variants: [
          { sku: "SC-1", color: "Siyah", size: "36-40", stock: 0, price: 0 },
          { sku: "SC-2", color: "Siyah", size: "41-45", stock: 9 },
        ],
      }),
    ]);

    const [card] = await searchActiveProducts("basic");

    expect(card).toEqual({
      id: "65f000000000000000000001",
      name: "Basic Çorap",
      slug: "urun-1",
      category: "socks",
      image: "https://cdn.example.test/1.jpg",
      priceFrom: 0,
      inStock: true,
    });
    expect(typeof card.id).toBe("string");
    expect(structuredClone(card)).toEqual(card);
  });

  it("returns an empty list when nothing matches", async () => {
    useDatabase([storedProduct({ name: "Çizgili Çorap" })]);
    expect(await searchActiveProducts("basic")).toEqual([]);
    expect(connectDB).toHaveBeenCalledOnce();
  });

  it.each([
    ["an empty string", ""],
    ["only whitespace", "     "],
    ["one character", "a".repeat(SEARCH_QUERY_MIN_LENGTH - 1)],
    ["one character with spaces around it", "  ı  "],
    ["one character over the limit", "a".repeat(SEARCH_QUERY_MAX_LENGTH + 1)],
    ["very long text", "a".repeat(10_000)],
    ["a NUL byte", "ba\u0000sic"],
    ["a line break", "basic\ntişört"],
    ["an array from a repeated ?q=", ["basic", "tişört"]],
    ["an operator object", { $ne: null }],
    ["a regex operator object", { $regex: ".*" }],
    ["a number", 42],
    ["null", null],
    ["undefined", undefined],
  ])("returns an empty list without touching the database for %s", async (_label, query) => {
    const list = await searchActiveProducts(query as unknown as string);
    expect(list).toEqual([]);
    expect(connectDB).not.toHaveBeenCalled();
    expect(aggregate).not.toHaveBeenCalled();
  });

  it("passes a database error on instead of reporting no results", async () => {
    const failure = new Error("connection lost");
    aggregate.mockRejectedValue(failure);

    await expect(searchActiveProducts("basic")).rejects.toBe(failure);
  });

  it("does not log the search text", async () => {
    const spies = (["log", "info", "warn", "error", "debug"] as const).map((method) =>
      vi.spyOn(console, method).mockImplementation(() => undefined),
    );
    const text = "gizliarama";

    useDatabase([storedProduct({ name: "Gizliarama Tişört" })]);
    await searchActiveProducts(text);
    await searchActiveProducts("x");
    aggregate.mockRejectedValue(new Error("connection lost"));
    await searchActiveProducts(text).catch(() => undefined);

    for (const spy of spies) {
      for (const call of spy.mock.calls) {
        expect(JSON.stringify(call)).not.toContain(text);
      }
    }
  });
});
