import { describe, expect, it } from "vitest";
import { cn, fieldAria } from "./ui";

describe("cn", () => {
  it("joins class names with a single space", () => {
    expect(cn("a", "b", "c")).toBe("a b c");
  });

  it.each<[string, false | null | undefined | ""]>([
    ["false", false],
    ["null", null],
    ["undefined", undefined],
    ["an empty string", ""],
  ])("skips %s parts without leaving extra spaces", (_label, part) => {
    expect(cn("a", part, "b")).toBe("a b");
    expect(cn(part, "a")).toBe("a");
    expect(cn("a", part)).toBe("a");
  });

  it("returns an empty string when no part is usable", () => {
    expect(cn()).toBe("");
    expect(cn(false, null, undefined, "")).toBe("");
  });

  it("keeps conflicting Tailwind utilities in the given order", () => {
    expect(cn("px-4", "text-sm", "px-2")).toBe("px-4 text-sm px-2");
  });

  it("keeps a conditional class only when its condition holds", () => {
    const isActive = true;
    const isDisabled = false;
    expect(cn("btn", isActive && "is-active", isDisabled && "is-disabled")).toBe("btn is-active");
  });
});

describe("fieldAria", () => {
  it("has no ids and is valid when there is neither hint nor error", () => {
    expect(fieldAria("email", {})).toStrictEqual({
      hintId: undefined,
      errorId: undefined,
      describedBy: undefined,
      invalid: false,
    });
  });

  it("points at the hint only when there is a hint", () => {
    expect(fieldAria("email", { hint: "Siparişin bu adrese gelir." })).toStrictEqual({
      hintId: "email-hint",
      errorId: undefined,
      describedBy: "email-hint",
      invalid: false,
    });
  });

  it("points at the error only and marks invalid when there is an error", () => {
    expect(fieldAria("email", { error: "Geçerli bir e-posta gir." })).toStrictEqual({
      hintId: undefined,
      errorId: "email-error",
      describedBy: "email-error",
      invalid: true,
    });
  });

  it("lists the error before the hint when there are both", () => {
    expect(
      fieldAria("email", { hint: "Siparişin bu adrese gelir.", error: "Geçerli bir e-posta gir." }),
    ).toStrictEqual({
      hintId: "email-hint",
      errorId: "email-error",
      describedBy: "email-error email-hint",
      invalid: true,
    });
  });

  it.each([
    ["an empty string", ""],
    ["null", null],
    ["undefined", undefined],
  ])("treats a hint and an error of %s as missing", (_label, value) => {
    const aria = fieldAria("qty", { hint: value, error: value });
    expect(aria).toStrictEqual({
      hintId: undefined,
      errorId: undefined,
      describedBy: undefined,
      invalid: false,
    });
  });

  it("treats an empty error as missing while still linking the hint", () => {
    expect(fieldAria("qty", { hint: "En fazla 10 adet.", error: "" })).toStrictEqual({
      hintId: "qty-hint",
      errorId: undefined,
      describedBy: "qty-hint",
      invalid: false,
    });
  });

  it("treats a null hint as missing while still linking the error", () => {
    expect(fieldAria("qty", { hint: null, error: "Adet 1 ile 10 arasında olmalı." })).toStrictEqual({
      hintId: undefined,
      errorId: "qty-error",
      describedBy: "qty-error",
      invalid: true,
    });
  });

  it("builds the ids from the given field id as is", () => {
    const aria = fieldAria("checkout-phone", { hint: "h", error: "e" });
    expect(aria.hintId).toBe("checkout-phone-hint");
    expect(aria.errorId).toBe("checkout-phone-error");
  });
});
