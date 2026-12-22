import { describe, expect, it } from "vitest";
import { MAX_QUANTITY_PER_LINE } from "@/lib/cart";
import { addToCartFormInput, addToCartInputSchema, guestIdSchema } from "./cart";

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
