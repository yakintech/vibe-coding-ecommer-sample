import { describe, expect, it } from "vitest";
import { type ButtonSize, type ButtonVariant, buttonClass } from "./button";

function classes(value: string): string[] {
  return value.split(" ");
}

// A class that only this variant or size produces.
const variantMarker: Record<ButtonVariant, string> = {
  primary: "bg-primary",
  secondary: "border-border-strong",
  ghost: "text-foreground",
  danger: "bg-danger",
};

const sizeMarker: Record<ButtonSize, string> = {
  sm: "h-9",
  md: "h-11",
  lg: "h-12",
};

const variantList = Object.keys(variantMarker) as ButtonVariant[];
const sizeList = Object.keys(sizeMarker) as ButtonSize[];

describe("buttonClass", () => {
  it("defaults to the primary variant at the medium size", () => {
    expect(buttonClass()).toBe(buttonClass({ variant: "primary", size: "md" }));
    expect(buttonClass({})).toBe(buttonClass({ variant: "primary", size: "md" }));
    const parts = classes(buttonClass());
    expect(parts).toContain("bg-primary");
    expect(parts).toContain("h-11");
  });

  it("does not stretch to full width unless asked", () => {
    expect(classes(buttonClass())).not.toContain("w-full");
    expect(classes(buttonClass({ fullWidth: false }))).not.toContain("w-full");
    expect(classes(buttonClass({ fullWidth: true }))).toContain("w-full");
  });

  it("puts the caller's className last", () => {
    const parts = classes(buttonClass({ fullWidth: true, className: "mt-4 px-8" }));
    expect(parts.slice(-2)).toStrictEqual(["mt-4", "px-8"]);
  });

  it("leaves no stray space when there is no className", () => {
    const value = buttonClass();
    expect(value).toBe(value.trim());
    expect(value).not.toMatch(/ {2}/);
  });

  it.each(variantList)("gives the %s variant its own classes and no other variant's", (variant) => {
    const parts = classes(buttonClass({ variant }));
    expect(parts).toContain(variantMarker[variant]);
    for (const other of variantList) {
      if (other !== variant && variantMarker[other] !== "text-foreground") {
        expect(parts).not.toContain(variantMarker[other]);
      }
    }
  });

  it("gives the ghost variant no background or border of its own", () => {
    const parts = classes(buttonClass({ variant: "ghost" }));
    expect(parts).not.toContain("bg-primary");
    expect(parts).not.toContain("bg-danger");
    expect(parts).not.toContain("bg-background");
    expect(parts).not.toContain("border");
  });

  it("keeps the primary and danger variants free of the outline border", () => {
    for (const variant of ["primary", "danger"] as const) {
      const parts = classes(buttonClass({ variant }));
      expect(parts).not.toContain("border");
      expect(parts).not.toContain("text-foreground");
    }
  });

  it("produces a different class string for every variant", () => {
    const values = variantList.map((variant) => buttonClass({ variant }));
    expect(new Set(values).size).toBe(variantList.length);
  });

  it.each(sizeList)("gives the %s size exactly one height, its own", (size) => {
    const parts = classes(buttonClass({ size }));
    expect(parts).toContain(sizeMarker[size]);
    expect(parts.filter((part) => /^h-\d+$/.test(part))).toStrictEqual([sizeMarker[size]]);
  });

  it("combines any variant with any size without mixing in others", () => {
    for (const variant of variantList) {
      for (const size of sizeList) {
        const parts = classes(buttonClass({ variant, size }));
        expect(parts).toContain(variantMarker[variant]);
        expect(parts.filter((part) => /^h-\d+$/.test(part))).toStrictEqual([sizeMarker[size]]);
      }
    }
  });
});
