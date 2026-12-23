import { describe, expect, it } from "vitest";
import type { CartLineStatus, CartViewLine } from "./cart-view";
import {
  CART_PATH,
  cartIssuesNotice,
  cartItemCountText,
  cartLineBadge,
  cartLineHref,
  cartLineTitle,
  cartLineVariantText,
  MISSING_PRODUCT_NAME,
} from "./cart-page";

describe("CART_PATH", () => {
  it("is the Turkish cart address", () => {
    expect(CART_PATH).toBe("/sepet");
  });
});

describe("cartLineBadge", () => {
  it("shows no badge for a line that can be bought as it is", () => {
    expect(cartLineBadge("available")).toBeNull();
  });

  it.each([
    ["insufficient-stock", { label: "Stokta yeterli adet yok", tone: "warning" }],
    ["out-of-stock", { label: "Stokta yok", tone: "danger" }],
    ["unavailable", { label: "Satışta değil", tone: "neutral" }],
  ] as const)("labels a %s line with its own text and tone", (status, badge) => {
    expect(cartLineBadge(status)).toStrictEqual(badge);
  });

  it.each(["insufficient-stock", "out-of-stock", "unavailable"] as const)(
    "puts no number in the %s label",
    (status) => {
      expect(cartLineBadge(status)?.label).not.toMatch(/\d/);
    },
  );
});

describe("cartLineTitle", () => {
  it("shows the product name", () => {
    expect(cartLineTitle({ name: "Çizgili Çorap" })).toBe("Çizgili Çorap");
  });

  it("shows the fallback text when the product is gone", () => {
    expect(cartLineTitle({ name: null })).toBe("Bu ürün artık satışta değil");
    expect(MISSING_PRODUCT_NAME).toBe("Bu ürün artık satışta değil");
  });
});

describe("cartLineHref", () => {
  it("links to the product page by slug", () => {
    expect(cartLineHref({ slug: "basic-tisort" })).toBe("/urun/basic-tisort");
  });

  it("has no link when there is no slug", () => {
    expect(cartLineHref({ slug: null })).toBeNull();
  });

  it.each([
    ["a parent directory step", "../admin"],
    ["a nested path", "a/b"],
    ["a protocol-relative host", "//evil.example"],
    ["a backslash", "..\\admin"],
    ["a query string", "x?redirect=//evil.example"],
    ["a fragment", "x#y"],
  ])("keeps a slug with %s inside the product path", (_label, slug) => {
    const href = cartLineHref({ slug });
    expect(href).not.toBeNull();
    expect(href?.startsWith("/urun/")).toBe(true);
    const rest = href?.slice("/urun/".length) ?? "";
    expect(rest).not.toMatch(/[/\\?#]/);
    expect(decodeURIComponent(rest)).toBe(slug);
    // Resolved as a URL, the link stays on the site and under /urun/.
    const resolved = new URL(href ?? "", "https://site.example");
    expect(resolved.origin).toBe("https://site.example");
    expect(resolved.pathname.startsWith("/urun/")).toBe(true);
    expect(resolved.search).toBe("");
    expect(resolved.hash).toBe("");
  });
});

describe("cartLineVariantText", () => {
  it("names the color and the size of a t-shirt", () => {
    expect(cartLineVariantText({ color: "Siyah", size: "M" })).toBe("Renk: Siyah · Beden: M");
  });

  it("names the color and the size of socks", () => {
    expect(cartLineVariantText({ color: "Lacivert", size: "36-40" })).toBe(
      "Renk: Lacivert · Beden: 36-40",
    );
  });

  it("names only the color when the size is unknown", () => {
    expect(cartLineVariantText({ color: "Kırmızı", size: null })).toBe("Renk: Kırmızı");
  });

  it("names only the size when the color is unknown", () => {
    expect(cartLineVariantText({ color: null, size: "XXL" })).toBe("Beden: XXL");
  });

  it("has no text when neither is known", () => {
    expect(cartLineVariantText({ color: null, size: null })).toBeNull();
  });
});

describe("cartItemCountText", () => {
  it.each([
    [0, "0 ürün"],
    [1, "1 ürün"],
    [12, "12 ürün"],
  ])("writes %i items as %j", (count, text) => {
    expect(cartItemCountText(count)).toBe(text);
  });
});

describe("cartIssuesNotice", () => {
  const withStatuses = (...statuses: CartLineStatus[]) => ({
    lines: statuses.map((status) => ({ status })) as unknown as CartViewLine[],
  });

  it("has no notice when every line can be bought", () => {
    expect(cartIssuesNotice(withStatuses("available", "available"))).toBeNull();
  });

  it("has no notice for an empty cart", () => {
    expect(cartIssuesNotice(withStatuses())).toBeNull();
  });

  it.each<CartLineStatus>(["out-of-stock", "unavailable"])(
    "says %s products were left out of the subtotal",
    (status) => {
      const notice = cartIssuesNotice(withStatuses("available", status));
      expect(notice).toMatch(/stokta olmayan/i);
      expect(notice).toMatch(/satışta olmayan/i);
      expect(notice).toMatch(/ara toplama eklenmedi/i);
      expect(notice).not.toMatch(/adet kadar stok yok/i);
      expect(notice).not.toMatch(/\d/);
    },
  );

  it("does not claim anything was left out when the only issue is too little stock", () => {
    const notice = cartIssuesNotice(withStatuses("available", "insufficient-stock"));
    expect(notice).toMatch(/adet kadar stok yok/i);
    expect(notice).not.toMatch(/ara toplama eklenmedi/i);
    expect(notice).not.toMatch(/\d/);
  });

  it("mentions both when some lines are left out and others are short of stock", () => {
    const notice = cartIssuesNotice(withStatuses("out-of-stock", "insufficient-stock"));
    expect(notice).toMatch(/ara toplama eklenmedi/i);
    expect(notice).toMatch(/adet kadar stok yok/i);
  });
});
