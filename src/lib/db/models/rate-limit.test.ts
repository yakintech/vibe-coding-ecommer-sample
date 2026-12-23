import { describe, expect, it } from "vitest";
import { RateLimitModel } from "./rate-limit";

describe("RateLimitModel indexes", () => {
  it("allows exactly one counter per key and window", () => {
    const unique = RateLimitModel.schema
      .indexes()
      .filter(([, options]) => options.unique === true);
    expect(unique).toEqual([[{ key: 1, windowStart: 1 }, expect.objectContaining({ unique: true })]]);
  });

  it("lets MongoDB delete a counter once its expiresAt has passed", () => {
    const ttl = RateLimitModel.schema
      .indexes()
      .filter(([, options]) => options.expireAfterSeconds !== undefined);
    expect(ttl).toEqual([[{ expiresAt: 1 }, expect.objectContaining({ expireAfterSeconds: 0 })]]);
  });

  it("does not accept fields outside the schema", () => {
    expect(RateLimitModel.schema.get("strict")).not.toBe(false);
  });
});
