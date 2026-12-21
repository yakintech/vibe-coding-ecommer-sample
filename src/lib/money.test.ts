import { describe, expect, it } from "vitest";
import { formatPrice } from "./money";

describe("formatPrice", () => {
  it("formats kuruş as Turkish lira", () => {
    expect(formatPrice(19990)).toBe("₺199,90");
    expect(formatPrice(5)).toBe("₺0,05");
  });

  it("groups thousands with a dot", () => {
    expect(formatPrice(125000)).toBe("₺1.250,00");
  });
});
