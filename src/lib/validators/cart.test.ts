import { describe, expect, it } from "vitest";
import { MAX_QUANTITY_PER_LINE } from "@/lib/cart";
import {
  addToCartFormInput,
  addToCartInputSchema,
  guestIdSchema,
  removeCartLineFormInput,
  removeCartLineInputSchema,
  setCartLineQuantityFormInput,
  setCartLineQuantityInputSchema,
} from "./cart";

function form(fields: Record<string, string | Blob>): FormData {
  const data = new FormData();
  for (const [name, value] of Object.entries(fields)) data.append(name, value);
  return data;
}

/** What the action does with a form: pick the fields, then parse them. */
function parseForm(input: unknown) {
  return addToCartInputSchema.safeParse(addToCartFormInput(input));
}

describe("addToCartFormInput", () => {
  it.each([
    ["one", "1", 1],
    ["a value inside the range", "3", 3],
    ["the per-line limit", String(MAX_QUANTITY_PER_LINE), MAX_QUANTITY_PER_LINE],
  ])("turns a quantity of %s into a number the schema accepts", (_label, text, quantity) => {
    const result = parseForm(form({ sku: "TS-BASIC-SIYAH-M", quantity: text }));
    expect(result.success).toBe(true);
    expect(result.data).toEqual({ sku: "TS-BASIC-SIYAH-M", quantity });
  });

  it("reads a socks SKU as well as a t-shirt SKU", () => {
    const result = parseForm(form({ sku: "CR-SPOR-BEYAZ-36-40", quantity: "2" }));
    expect(result.data).toEqual({ sku: "CR-SPOR-BEYAZ-36-40", quantity: 2 });
  });

  it("leaves every field other than sku and quantity behind", () => {
    const picked = addToCartFormInput(
      form({
        sku: "TS-M",
        quantity: "2",
        price: "1",
        unitPrice: "1",
        productId: "65f000000000000000000001",
        guestId: "someone-elses-cart-id",
        userId: "65f000000000000000000002",
        stock: "999",
        "sku[$ne]": "",
      }),
    );
    expect(picked).toEqual({ sku: "TS-M", quantity: 2 });
    expect(Object.keys(picked as object).sort()).toEqual(["quantity", "sku"]);
  });

  it.each([
    ["empty", ""],
    ["only spaces", "   "],
    ["zero", "0"],
    ["negative", "-1"],
    ["a decimal", "1.5"],
    ["a Turkish decimal", "1,5"],
    ["a whole number written as a decimal", "2.0"],
    ["exponent notation", "1e1"],
    ["hexadecimal", "0x2"],
    ["letters", "abc"],
    ["Turkish letters", "iki"],
    ["Infinity", "Infinity"],
    ["a very large number", "99999999999999999999"],
    ["one above the per-line limit", String(MAX_QUANTITY_PER_LINE + 1)],
  ])("refuses a quantity that is %s", (_label, quantity) => {
    expect(parseForm(form({ sku: "TS-M", quantity })).success).toBe(false);
  });

  it("refuses a form without a quantity", () => {
    expect(parseForm(form({ sku: "TS-M" })).success).toBe(false);
  });

  it("refuses a form without a SKU", () => {
    expect(parseForm(form({ quantity: "1" })).success).toBe(false);
  });

  it("refuses a file sent as the SKU", () => {
    const file = new File(["TS-M"], "sku.txt", { type: "text/plain" });
    expect(parseForm(form({ sku: file, quantity: "1" })).success).toBe(false);
  });

  it("refuses a file sent as the quantity", () => {
    const file = new File(["1"], "quantity.txt", { type: "text/plain" });
    expect(parseForm(form({ sku: "TS-M", quantity: file })).success).toBe(false);
  });

  it.each([
    ["undefined", undefined],
    ["null", null],
    ["a string", "sku=TS-M&quantity=1"],
    ["a plain object with valid fields", { sku: "TS-M", quantity: 1 }],
    ["an object with a get method", { get: () => "1" }],
    ["URLSearchParams", new URLSearchParams({ sku: "TS-M", quantity: "1" })],
  ])("refuses input that is not form data (%s) without throwing", (_label, input) => {
    expect(() => addToCartFormInput(input)).not.toThrow();
    expect(parseForm(input).success).toBe(false);
  });
});

describe("addToCartInputSchema", () => {
  it("accepts a SKU and a quantity", () => {
    const result = addToCartInputSchema.safeParse({ sku: "TS-BASIC-SIYAH-M", quantity: 2 });
    expect(result.success).toBe(true);
  });

  it("trims the SKU", () => {
    const result = addToCartInputSchema.parse({ sku: "  TS-BASIC-SIYAH-M ", quantity: 1 });
    expect(result.sku).toBe("TS-BASIC-SIYAH-M");
  });

  it("accepts the per-line limit as quantity", () => {
    const result = addToCartInputSchema.safeParse({ sku: "TS-M", quantity: MAX_QUANTITY_PER_LINE });
    expect(result.success).toBe(true);
  });

  it.each([0, -1, 1.5, MAX_QUANTITY_PER_LINE + 1, Number.NaN, Infinity, "2", null, undefined])(
    "rejects quantity %j",
    (quantity) => {
      expect(addToCartInputSchema.safeParse({ sku: "TS-M", quantity }).success).toBe(false);
    },
  );

  it.each([
    ["an empty string", ""],
    ["only spaces", "   "],
    ["an overlong string", "A".repeat(65)],
    ["a query operator object", { $ne: null }],
    ["an array", ["TS-M"]],
    ["a number", 42],
    ["null", null],
    ["undefined", undefined],
  ])("rejects a SKU that is %s", (_label, sku) => {
    expect(addToCartInputSchema.safeParse({ sku, quantity: 1 }).success).toBe(false);
  });

  it("drops fields the customer must not set", () => {
    const result = addToCartInputSchema.parse({
      sku: "TS-M",
      quantity: 1,
      price: 1,
      productId: "65f000000000000000000001",
      guestId: "someone-elses-cart-id",
    });
    expect(result).toEqual({ sku: "TS-M", quantity: 1 });
  });
});

describe("guestIdSchema", () => {
  it.each(["3f0c2a4e-9b1d-4c7a-8e2f-5a6b7c8d9e0f", "aB3_-".repeat(8)])("accepts %j", (id) => {
    expect(guestIdSchema.safeParse(id).success).toBe(true);
  });

  it.each([
    ["too short", "abc"],
    ["too long", "a".repeat(129)],
    ["with other characters", "aaaaaaaaaaaaaaaa$ne"],
    ["an operator object", { $ne: null }],
    ["empty", ""],
  ])("rejects an id that is %s", (_label, id) => {
    expect(guestIdSchema.safeParse(id).success).toBe(false);
  });
});

describe("setCartLineQuantityInputSchema", () => {
  it.each([
    ["a t-shirt line", "TS-BASIC-SIYAH-M"],
    ["a socks line", "CR-SPOR-BEYAZ-36-40"],
  ])("accepts the SKU of %s with a quantity", (_label, sku) => {
    expect(setCartLineQuantityInputSchema.parse({ sku, quantity: 2 })).toStrictEqual({
      sku,
      quantity: 2,
    });
  });

  it("trims the SKU", () => {
    expect(setCartLineQuantityInputSchema.parse({ sku: " TS-M  ", quantity: 1 }).sku).toBe("TS-M");
  });

  it.each([1, MAX_QUANTITY_PER_LINE])("accepts the boundary quantity %i", (quantity) => {
    expect(setCartLineQuantityInputSchema.safeParse({ sku: "TS-M", quantity }).success).toBe(true);
  });

  it.each([
    ["zero", 0],
    ["negative", -1],
    ["a decimal", 1.5],
    ["one above the per-line limit", MAX_QUANTITY_PER_LINE + 1],
    ["NaN", Number.NaN],
    ["Infinity", Infinity],
    ["text", "2"],
    ["null", null],
    ["missing", undefined],
    ["an operator object", { $gt: 0 }],
  ])("rejects a quantity that is %s", (_label, quantity) => {
    expect(setCartLineQuantityInputSchema.safeParse({ sku: "TS-M", quantity }).success).toBe(false);
  });

  it.each([
    ["an empty string", ""],
    ["only spaces", "   "],
    ["an overlong string", "A".repeat(65)],
    ["a query operator object", { $ne: null }],
    ["an array", ["TS-M"]],
    ["a number", 42],
    ["missing", undefined],
  ])("rejects a SKU that is %s", (_label, sku) => {
    expect(setCartLineQuantityInputSchema.safeParse({ sku, quantity: 1 }).success).toBe(false);
  });

  it("accepts a SKU at the 64 character limit", () => {
    expect(
      setCartLineQuantityInputSchema.safeParse({ sku: "A".repeat(64), quantity: 1 }).success,
    ).toBe(true);
  });

  it("drops the cart id, price, product id and every other field the customer must not set", () => {
    const result = setCartLineQuantityInputSchema.parse({
      sku: "TS-M",
      quantity: 3,
      guestId: "someone-elses-cart-id",
      userId: "65f000000000000000000002",
      price: 1,
      unitPrice: 1,
      productId: "65f000000000000000000001",
      stock: 999,
    });
    expect(result).toStrictEqual({ sku: "TS-M", quantity: 3 });
  });
});

describe("removeCartLineInputSchema", () => {
  it.each(["TS-BASIC-SIYAH-M", "CR-SPOR-BEYAZ-36-40"])("accepts the SKU %j", (sku) => {
    expect(removeCartLineInputSchema.parse({ sku })).toStrictEqual({ sku });
  });

  it("trims the SKU", () => {
    expect(removeCartLineInputSchema.parse({ sku: "  TS-M " })).toStrictEqual({ sku: "TS-M" });
  });

  it.each([
    ["an empty string", ""],
    ["only spaces", "   "],
    ["an overlong string", "A".repeat(65)],
    ["a query operator object", { $ne: null }],
    ["a regex operator", { $regex: ".*" }],
    ["an array", ["TS-M"]],
    ["a number", 42],
    ["missing", undefined],
  ])("rejects a SKU that is %s", (_label, sku) => {
    expect(removeCartLineInputSchema.safeParse({ sku }).success).toBe(false);
  });

  it.each([
    ["null", null],
    ["undefined", undefined],
    ["a string", "TS-M"],
  ])("rejects input that is %s", (_label, input) => {
    expect(removeCartLineInputSchema.safeParse(input).success).toBe(false);
  });

  it("keeps only the SKU, dropping the cart id, quantity, price and product id", () => {
    const result = removeCartLineInputSchema.parse({
      sku: "TS-M",
      guestId: "someone-elses-cart-id",
      userId: "65f000000000000000000002",
      quantity: 5,
      price: 1,
      productId: "65f000000000000000000001",
    });
    expect(result).toStrictEqual({ sku: "TS-M" });
  });
});

describe("setCartLineQuantityFormInput", () => {
  function parseQuantityForm(input: unknown) {
    return setCartLineQuantityInputSchema.safeParse(setCartLineQuantityFormInput(input));
  }

  it.each([
    ["one", "1", 1],
    ["the per-line limit", String(MAX_QUANTITY_PER_LINE), MAX_QUANTITY_PER_LINE],
  ])("turns a quantity of %s into a number the schema accepts", (_label, text, quantity) => {
    const result = parseQuantityForm(form({ sku: "CR-SPOR-BEYAZ-36-40", quantity: text }));
    expect(result.data).toStrictEqual({ sku: "CR-SPOR-BEYAZ-36-40", quantity });
  });

  it("reads only the sku and quantity fields", () => {
    const picked = setCartLineQuantityFormInput(
      form({
        sku: "TS-M",
        quantity: "2",
        guestId: "someone-elses-cart-id",
        userId: "65f000000000000000000002",
        price: "1",
        productId: "65f000000000000000000001",
        "sku[$ne]": "",
      }),
    );
    expect(picked).toStrictEqual({ sku: "TS-M", quantity: 2 });
  });

  it.each([
    ["empty", ""],
    ["zero", "0"],
    ["negative", "-1"],
    ["a decimal", "1.5"],
    ["a Turkish decimal", "1,5"],
    ["exponent notation", "1e1"],
    ["letters", "abc"],
    ["one above the per-line limit", String(MAX_QUANTITY_PER_LINE + 1)],
    ["a very large number", "99999999999999999999"],
  ])("leads to a refusal for a quantity that is %s", (_label, quantity) => {
    expect(parseQuantityForm(form({ sku: "TS-M", quantity })).success).toBe(false);
  });

  it("leads to a refusal when the quantity field is missing", () => {
    expect(parseQuantityForm(form({ sku: "TS-M" })).success).toBe(false);
  });

  it.each([
    ["undefined", undefined],
    ["null", null],
    ["a plain object with valid fields", { sku: "TS-M", quantity: 1 }],
    ["URLSearchParams", new URLSearchParams({ sku: "TS-M", quantity: "1" })],
  ])("refuses input that is not form data (%s) without throwing", (_label, input) => {
    expect(() => setCartLineQuantityFormInput(input)).not.toThrow();
    expect(parseQuantityForm(input).success).toBe(false);
  });
});

describe("removeCartLineFormInput", () => {
  function parseRemoveForm(input: unknown) {
    return removeCartLineInputSchema.safeParse(removeCartLineFormInput(input));
  }

  it("reads the line's SKU", () => {
    expect(parseRemoveForm(form({ sku: "CR-SPOR-BEYAZ-36-40" })).data).toStrictEqual({
      sku: "CR-SPOR-BEYAZ-36-40",
    });
  });

  it("reads only the sku field", () => {
    const picked = removeCartLineFormInput(
      form({
        sku: "TS-M",
        quantity: "3",
        guestId: "someone-elses-cart-id",
        userId: "65f000000000000000000002",
        productId: "65f000000000000000000001",
        "sku[$ne]": "",
      }),
    );
    expect(picked).toStrictEqual({ sku: "TS-M" });
  });

  it("leads to a refusal when the SKU field is missing", () => {
    expect(parseRemoveForm(form({ quantity: "1" })).success).toBe(false);
  });

  it("leads to a refusal when a file is sent as the SKU", () => {
    const file = new File(["TS-M"], "sku.txt", { type: "text/plain" });
    expect(parseRemoveForm(form({ sku: file })).success).toBe(false);
  });

  it.each([
    ["undefined", undefined],
    ["null", null],
    ["a plain object with a SKU", { sku: "TS-M" }],
    ["URLSearchParams", new URLSearchParams({ sku: "TS-M" })],
  ])("refuses input that is not form data (%s) without throwing", (_label, input) => {
    expect(() => removeCartLineFormInput(input)).not.toThrow();
    expect(removeCartLineFormInput(input)).toBeUndefined();
    expect(parseRemoveForm(input).success).toBe(false);
  });
});
