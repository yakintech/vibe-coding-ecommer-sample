import { describe, expect, it } from "vitest";
import { MAX_QUANTITY_PER_LINE, type CartLineFormState } from "./cart";
import type { CartLineStatus, CartViewLine } from "./cart-view";
import {
  canChangeCartLineQuantity,
  CART_LINE_UPDATED_TEXT,
  CART_PATH,
  cartLineControlLabels,
  cartLineQuantityDefault,
  cartLineQuantityOptions,
  cartLineStatusMessage,
  cartIssuesNotice,
  cartItemCountText,
  cartLineBadge,
  cartLineHref,
  cartLineTitle,
  cartLineVariantText,
  FREE_SHIPPING_TEXT,
  freeShippingRemainingText,
  MISSING_PRODUCT_NAME,
  NO_SHIPPING_TEXT,
  ORDER_TOTAL_LABEL,
  SHIPPING_LABEL,
  shippingText,
  SUBTOTAL_LABEL,
} from "./cart-page";
import { formatPrice } from "./money";
import { SHIPPING } from "./pricing";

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

describe("canChangeCartLineQuantity", () => {
  it.each([
    ["available", true],
    ["insufficient-stock", true],
    ["out-of-stock", false],
    ["unavailable", false],
  ] as const)("is %s -> %s", (status, editable) => {
    expect(canChangeCartLineQuantity(status)).toBe(editable);
  });
});

describe("cartLineQuantityOptions", () => {
  it("offers every whole quantity from 1 to the per-line limit, in order", () => {
    expect(cartLineQuantityOptions()).toStrictEqual(
      Array.from({ length: MAX_QUANTITY_PER_LINE }, (_, index) => index + 1),
    );
    expect(cartLineQuantityOptions()).toStrictEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
  });
});

describe("cartLineQuantityDefault", () => {
  it.each([
    ["one", 1, 1],
    ["a quantity inside the range", 4, 4],
    ["the per-line limit", MAX_QUANTITY_PER_LINE, MAX_QUANTITY_PER_LINE],
    ["one above the per-line limit", MAX_QUANTITY_PER_LINE + 1, MAX_QUANTITY_PER_LINE],
    ["a far larger quantity", 500, MAX_QUANTITY_PER_LINE],
    ["zero", 0, 1],
    ["a negative quantity", -3, 1],
    ["NaN", Number.NaN, 1],
    ["Infinity", Infinity, 1],
    ["a decimal, cut to the whole part", 3.9, 3],
    ["a decimal below one", 0.5, 1],
  ])("shows %s as a quantity the picker offers", (_label, quantity, shown) => {
    expect(cartLineQuantityDefault(quantity)).toBe(shown);
    expect(cartLineQuantityOptions()).toContain(cartLineQuantityDefault(quantity));
  });
});

describe("cartLineControlLabels", () => {
  it("names the product in every control's label", () => {
    expect(cartLineControlLabels({ name: "Basic Tişört" })).toStrictEqual({
      quantity: "Adet, Basic Tişört",
      update: "Basic Tişört adedini güncelle",
      remove: "Basic Tişört ürününü sepetten kaldır",
    });
  });

  it("keeps Turkish letters in a socks name as they are", () => {
    expect(cartLineControlLabels({ name: "Çizgili Şık Çorap" })).toStrictEqual({
      quantity: "Adet, Çizgili Şık Çorap",
      update: "Çizgili Şık Çorap adedini güncelle",
      remove: "Çizgili Şık Çorap ürününü sepetten kaldır",
    });
  });

  it("uses general labels for a line whose product is gone", () => {
    expect(cartLineControlLabels({ name: null })).toStrictEqual({
      quantity: "Adet",
      update: "Adedi güncelle",
      remove: "Satışta olmayan ürünü sepetten kaldır",
    });
  });
});

describe("cartLineStatusMessage", () => {
  const failed = (message: string): CartLineFormState => ({ ok: false, message });
  const succeeded: CartLineFormState = { ok: true, itemCount: 3 };

  it("says nothing before any form was submitted", () => {
    expect(
      cartLineStatusMessage({
        quantityState: null,
        removeState: null,
        last: null,
        pending: false,
      }),
    ).toBeNull();
  });

  it("says nothing before any submission even if a state is present", () => {
    expect(
      cartLineStatusMessage({
        quantityState: failed("Hata."),
        removeState: failed("Hata."),
        last: null,
        pending: false,
      }),
    ).toBeNull();
  });

  it.each(["quantity", "remove"] as const)(
    "says nothing while a request is in flight after a %s submission, even over an old answer",
    (last) => {
      expect(
        cartLineStatusMessage({
          quantityState: failed("Eski hata."),
          removeState: failed("Eski hata."),
          last,
          pending: true,
        }),
      ).toBeNull();
    },
  );

  it.each(["quantity", "remove"] as const)(
    "says nothing when the last submitted %s form has no answer yet",
    (last) => {
      expect(
        cartLineStatusMessage({ quantityState: null, removeState: null, last, pending: false }),
      ).toBeNull();
    },
  );

  it("shows the quantity action's message as an error when the quantity change was refused", () => {
    expect(
      cartLineStatusMessage({
        quantityState: failed("İstediğiniz adet için yeterli stok yok."),
        removeState: null,
        last: "quantity",
        pending: false,
      }),
    ).toStrictEqual({ tone: "error", text: "İstediğiniz adet için yeterli stok yok." });
  });

  it("confirms a successful quantity change", () => {
    expect(
      cartLineStatusMessage({
        quantityState: succeeded,
        removeState: null,
        last: "quantity",
        pending: false,
      }),
    ).toStrictEqual({ tone: "success", text: "Adet güncellendi." });
    expect(CART_LINE_UPDATED_TEXT).toBe("Adet güncellendi.");
  });

  it("shows the removal action's message as an error when the removal was refused", () => {
    expect(
      cartLineStatusMessage({
        quantityState: null,
        removeState: failed("Ürün sepetten çıkarılamadı."),
        last: "remove",
        pending: false,
      }),
    ).toStrictEqual({ tone: "error", text: "Ürün sepetten çıkarılamadı." });
  });

  it("says nothing after a successful removal", () => {
    expect(
      cartLineStatusMessage({
        quantityState: null,
        removeState: succeeded,
        last: "remove",
        pending: false,
      }),
    ).toBeNull();
  });

  it("shows the removal's refusal, not an earlier quantity success, when removal was submitted last", () => {
    expect(
      cartLineStatusMessage({
        quantityState: succeeded,
        removeState: failed("Kaldırılamadı."),
        last: "remove",
        pending: false,
      }),
    ).toStrictEqual({ tone: "error", text: "Kaldırılamadı." });
  });

  it("shows the quantity success, not an earlier removal refusal, when quantity was submitted last", () => {
    expect(
      cartLineStatusMessage({
        quantityState: succeeded,
        removeState: failed("Kaldırılamadı."),
        last: "quantity",
        pending: false,
      }),
    ).toStrictEqual({ tone: "success", text: CART_LINE_UPDATED_TEXT });
  });

  it("says nothing after a successful removal even if an earlier quantity change failed", () => {
    expect(
      cartLineStatusMessage({
        quantityState: failed("Eski hata."),
        removeState: succeeded,
        last: "remove",
        pending: false,
      }),
    ).toBeNull();
  });
});

describe("summary labels", () => {
  it("names the subtotal, shipping and grand total rows in Turkish", () => {
    expect(SUBTOTAL_LABEL).toBe("Ara toplam");
    expect(SHIPPING_LABEL).toBe("Kargo");
    expect(ORDER_TOTAL_LABEL).toBe("Genel toplam");
  });
});

describe("shippingText", () => {
  const withLineTotals = (shipping: number, ...lineTotals: (number | null)[]) => ({
    shipping,
    lines: lineTotals.map((lineTotal) => ({ lineTotal })) as unknown as CartViewLine[],
  });

  it("says shipping is free when the fee is 0 and something can be bought", () => {
    expect(shippingText(withLineTotals(0, 75000))).toBe("Ücretsiz");
    expect(FREE_SHIPPING_TEXT).toBe("Ücretsiz");
  });

  it("has no text when a fee is charged, so the row shows the fee as a price", () => {
    expect(shippingText(withLineTotals(SHIPPING.fee, 74999))).toBeNull();
  });

  it("has no text for a buyable line priced 0, which is charged the fee", () => {
    expect(shippingText(withLineTotals(SHIPPING.fee, 0))).toBeNull();
  });

  it("counts a line priced 0 as something to ship, not as nothing", () => {
    expect(shippingText(withLineTotals(0, 0))).toBe(FREE_SHIPPING_TEXT);
  });

  it.each([
    ["an empty cart", withLineTotals(0)],
    ["a cart whose lines cannot be bought", withLineTotals(0, null, null)],
  ])("shows a dash, not \"Ücretsiz\", for %s", (_label, cart) => {
    expect(shippingText(cart)).toBe("—");
    expect(NO_SHIPPING_TEXT).toBe("—");
  });

  it("shows shipping as free when a buyable line sits next to lines that cannot be bought", () => {
    expect(shippingText(withLineTotals(0, null, 80000))).toBe(FREE_SHIPPING_TEXT);
  });
});

describe("freeShippingRemainingText", () => {
  it("tells how much more is needed, formatted as a price", () => {
    expect(freeShippingRemainingText({ freeShippingRemaining: 25010 })).toBe(
      "Ücretsiz kargoya ₺250,10 kaldı",
    );
  });

  it.each([
    ["one kuruş", 1, "₺0,01"],
    ["the whole threshold, for a cart priced 0", SHIPPING.freeThreshold, "₺750,00"],
  ])("writes %s with formatPrice", (_label, remaining, price) => {
    expect(freeShippingRemainingText({ freeShippingRemaining: remaining })).toBe(
      `Ücretsiz kargoya ${price} kaldı`,
    );
    expect(price).toBe(formatPrice(remaining));
  });

  it("has no note when shipping is already free or there is nothing to ship", () => {
    expect(freeShippingRemainingText({ freeShippingRemaining: null })).toBeNull();
  });
});
