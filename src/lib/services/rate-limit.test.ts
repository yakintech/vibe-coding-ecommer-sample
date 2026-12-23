import { createHash, createHmac } from "node:crypto";
import { inspect } from "node:util";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { connectDB, findOneAndUpdate } = vi.hoisted(() => ({
  connectDB: vi.fn(),
  findOneAndUpdate: vi.fn(),
}));

vi.mock("@/lib/db/connect", () => ({ connectDB }));
vi.mock("@/lib/db/models/rate-limit", () => ({
  RateLimitModel: { findOneAndUpdate },
}));

import {
  ADD_TO_CART_RATE_LIMIT,
  MIN_RATE_LIMIT_SECRET_LENGTH,
  type RateLimitClient,
} from "@/lib/rate-limit";
import { consumeRateLimit } from "./rate-limit";

const policy = ADD_TO_CART_RATE_LIMIT;
const WINDOW_MS = policy.windowSeconds * 1000;
const IP = "203.0.113.7";
const ipClient: RateLimitClient = { kind: "ip", ip: IP };

/** 2026-12-23T10:15:00.000Z plus 42.5 seconds: well inside one window. */
const WINDOW_START_MS = Date.UTC(2026, 11, 23, 10, 15, 0);
const NOW_MS = WINDOW_START_MS + 42_500;

/** 44 characters, the length `openssl rand -base64 32` gives. */
const SECRET = "Zm9vYmFyLXJhdGUtbGltaXQtc2VjcmV0LWZvci10ZXN0cw==";
const OTHER_SECRET = "b3RoZXItcmF0ZS1saW1pdC1zZWNyZXQtZm9yLXRlc3Rz";

function hmacHex(secret: string, text: string): string {
  return createHmac("sha256", secret).update(text).digest("hex");
}

/** A Mongoose query stand-in: `.select().lean()` resolves to (or rejects with) the outcome. */
function query(outcome: unknown) {
  const chain = {
    select: () => chain,
    lean: () => (outcome instanceof Error ? Promise.reject(outcome) : Promise.resolve(outcome)),
  };
  return chain;
}

function duplicateKeyError() {
  const error = new Error(
    `E11000 duplicate key error collection: ecommerce.rateLimits dup key: { key: "cart-add:ip:${hmacHex(SECRET, IP)}" }`,
  );
  error.name = "MongoServerError";
  return Object.assign(error, { code: 11000 });
}

function counter(count: number) {
  return { _id: "65f000000000000000000001", count };
}

beforeEach(() => {
  vi.resetAllMocks();
  connectDB.mockResolvedValue(undefined);
  findOneAndUpdate.mockReturnValue(query(counter(1)));
  vi.stubEnv("RATE_LIMIT_SECRET", SECRET);
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

describe("consumeRateLimit query", () => {
  it("increments the counter of the client's HMAC key and window with one upsert", async () => {
    await consumeRateLimit(policy, ipClient, NOW_MS);

    expect(connectDB).toHaveBeenCalledOnce();
    expect(findOneAndUpdate).toHaveBeenCalledOnce();
    const [filter, update, options] = findOneAndUpdate.mock.calls[0];
    expect(filter).toStrictEqual({
      key: `cart-add:ip:${hmacHex(SECRET, IP)}`,
      windowStart: new Date(WINDOW_START_MS),
    });
    expect(filter.key).not.toBe(`cart-add:ip:${createHash("sha256").update(IP).digest("hex")}`);
    expect(Object.keys(update).sort()).toEqual(["$inc", "$setOnInsert"]);
    expect(update.$inc).toStrictEqual({ count: 1 });
    expect(Object.keys(update.$setOnInsert)).toEqual(["expiresAt"]);
    expect(options).toMatchObject({ upsert: true });
  });

  it("returns the counter as it is after the increment, not before", async () => {
    await consumeRateLimit(policy, ipClient, NOW_MS);
    const options = findOneAndUpdate.mock.calls[0][2] as Record<string, unknown>;
    expect(options.returnDocument === "after" || options.new === true).toBe(true);
  });

  it("sets an expiry no earlier than the end of the window, only when the counter is created", async () => {
    await consumeRateLimit(policy, ipClient, NOW_MS);
    const update = findOneAndUpdate.mock.calls[0][1] as { $setOnInsert: { expiresAt: Date } };
    expect(update.$setOnInsert.expiresAt).toBeInstanceOf(Date);
    expect(update.$setOnInsert.expiresAt.getTime()).toBeGreaterThanOrEqual(WINDOW_START_MS + WINDOW_MS);
  });

  it("connects to the database before counting", async () => {
    await consumeRateLimit(policy, ipClient, NOW_MS);
    expect(connectDB.mock.invocationCallOrder[0]).toBeLessThan(
      findOneAndUpdate.mock.invocationCallOrder[0],
    );
  });

  it("never stores or sends the IP or the secret in clear text", async () => {
    await consumeRateLimit(policy, { kind: "ip", ip: "2001:db8:1:2::/64" }, NOW_MS);
    const sent = JSON.stringify(findOneAndUpdate.mock.calls[0]);
    expect(sent).not.toContain("2001");
    expect(sent).not.toContain(SECRET);
    expect(findOneAndUpdate.mock.calls[0][0].key).toBe(
      `cart-add:ip:${hmacHex(SECRET, "2001:db8:1:2::/64")}`,
    );
  });

  it("reads the secret at call time, so a changed secret gives a different key", async () => {
    await consumeRateLimit(policy, ipClient, NOW_MS);
    vi.stubEnv("RATE_LIMIT_SECRET", OTHER_SECRET);
    await consumeRateLimit(policy, ipClient, NOW_MS);

    const first = findOneAndUpdate.mock.calls[0][0].key;
    const second = findOneAndUpdate.mock.calls[1][0].key;
    expect(first).toBe(`cart-add:ip:${hmacHex(SECRET, IP)}`);
    expect(second).toBe(`cart-add:ip:${hmacHex(OTHER_SECRET, IP)}`);
  });

  it.each([
    ["unknown", { kind: "unknown" } as const, "cart-add:unknown"],
    ["local", { kind: "local" } as const, "cart-add:local"],
  ])("counts a %s client in its fixed bucket", async (_label, client, key) => {
    await consumeRateLimit(policy, client, NOW_MS);
    expect(findOneAndUpdate.mock.calls[0][0]).toStrictEqual({
      key,
      windowStart: new Date(WINDOW_START_MS),
    });
  });

  it.each([
    ["at the first millisecond of a window", WINDOW_START_MS, WINDOW_START_MS],
    ["at the last millisecond of a window", WINDOW_START_MS + WINDOW_MS - 1, WINDOW_START_MS],
    ["at the first millisecond of the next window", WINDOW_START_MS + WINDOW_MS, WINDOW_START_MS + WINDOW_MS],
  ])("counts a request %s in the epoch-aligned window", async (_label, nowMs, expected) => {
    await consumeRateLimit(policy, ipClient, nowMs);
    expect(findOneAndUpdate.mock.calls[0][0].windowStart).toStrictEqual(new Date(expected));
  });

  it("uses the current time when none is given", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(NOW_MS);
    await consumeRateLimit(policy, ipClient);
    expect(findOneAndUpdate.mock.calls[0][0].windowStart).toStrictEqual(new Date(WINDOW_START_MS));
  });
});

describe("consumeRateLimit decision", () => {
  it.each([
    ["the first request of a window", 1, true, false],
    ["the request one below the limit", policy.limit - 1, true, false],
    ["the request at the limit", policy.limit, true, false],
    ["the first request over the limit", policy.limit + 1, false, true],
    ["the second request over the limit", policy.limit + 2, false, false],
    ["a request far over the limit", policy.limit + 500, false, false],
    ["a counter of zero", 0, false, false],
    ["a non-integer counter", 1.5, false, false],
  ])(
    "answers %s (count %s) with allowed: %s, firstRefusal: %s",
    async (_label, count, allowed, firstRefusal) => {
      findOneAndUpdate.mockReturnValue(query(counter(count)));
      expect(await consumeRateLimit(policy, ipClient, NOW_MS)).toStrictEqual({
        allowed,
        firstRefusal,
      });
    },
  );

  it("refuses, but not as a first refusal, when the upsert returns a counter without a count", async () => {
    findOneAndUpdate.mockReturnValue(query({ _id: "65f000000000000000000001" }));
    expect(await consumeRateLimit(policy, ipClient, NOW_MS)).toStrictEqual({
      allowed: false,
      firstRefusal: false,
    });
  });

  it("throws instead of answering when the upsert returns null", async () => {
    findOneAndUpdate.mockReturnValue(query(null));
    await expect(consumeRateLimit(policy, ipClient, NOW_MS)).rejects.toThrow(Error);
  });

  it("returns a plain result without the counter, its key, the count or the secret", async () => {
    findOneAndUpdate.mockReturnValue(query(counter(5)));
    const result = await consumeRateLimit(policy, ipClient, NOW_MS);
    expect(result).toStrictEqual({ allowed: true, firstRefusal: false });
    expect(structuredClone(result)).toStrictEqual(result);
    const serialised = JSON.stringify(result);
    expect(serialised).not.toContain(SECRET);
    expect(serialised).not.toContain(hmacHex(SECRET, IP));
    expect(serialised).not.toContain("5");
  });
});

describe("consumeRateLimit secret", () => {
  it.each([
    ["missing", undefined],
    ["empty", ""],
    ["only whitespace", " ".repeat(40)],
    ["one character short", "s".repeat(MIN_RATE_LIMIT_SECRET_LENGTH - 1)],
    ["short once trimmed", `   ${"s".repeat(MIN_RATE_LIMIT_SECRET_LENGTH - 1)}   `],
  ])("throws for an IP client before touching the database when the secret is %s", async (_label, value) => {
    vi.stubEnv("RATE_LIMIT_SECRET", value);

    await expect(consumeRateLimit(policy, ipClient, NOW_MS)).rejects.toThrow(Error);
    expect(connectDB).not.toHaveBeenCalled();
    expect(findOneAndUpdate).not.toHaveBeenCalled();
  });

  it("does not quote a short secret in the error it throws", async () => {
    const short = "short-but-secret-value";
    vi.stubEnv("RATE_LIMIT_SECRET", short);
    const error: unknown = await consumeRateLimit(policy, ipClient, NOW_MS).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(Error);
    expect((error as Error).message).not.toContain(short);
    expect(inspect(error)).not.toContain(short);
  });

  it("accepts a secret of exactly the minimum length", async () => {
    const exact = "e".repeat(MIN_RATE_LIMIT_SECRET_LENGTH);
    vi.stubEnv("RATE_LIMIT_SECRET", exact);
    await consumeRateLimit(policy, ipClient, NOW_MS);
    expect(findOneAndUpdate.mock.calls[0][0].key).toMatch(/^cart-add:ip:[0-9a-f]{64}$/);
  });

  it.each([
    ["unknown", { kind: "unknown" } as const, "cart-add:unknown"],
    ["local", { kind: "local" } as const, "cart-add:local"],
  ])("counts a %s client without needing the secret", async (_label, client, key) => {
    vi.stubEnv("RATE_LIMIT_SECRET", undefined);
    expect(await consumeRateLimit(policy, client, NOW_MS)).toStrictEqual({
      allowed: true,
      firstRefusal: false,
    });
    expect(findOneAndUpdate.mock.calls[0][0]).toStrictEqual({
      key,
      windowStart: new Date(WINDOW_START_MS),
    });
  });
});

describe("consumeRateLimit failures", () => {
  it("retries once with the same upsert when two first requests race on the unique index", async () => {
    findOneAndUpdate
      .mockReturnValueOnce(query(duplicateKeyError()))
      .mockReturnValueOnce(query(counter(2)));

    expect(await consumeRateLimit(policy, ipClient, NOW_MS)).toStrictEqual({
      allowed: true,
      firstRefusal: false,
    });
    expect(findOneAndUpdate).toHaveBeenCalledTimes(2);
    expect(findOneAndUpdate.mock.calls[1]).toStrictEqual(findOneAndUpdate.mock.calls[0]);
  });

  it("uses the retried count for the decision", async () => {
    findOneAndUpdate
      .mockReturnValueOnce(query(duplicateKeyError()))
      .mockReturnValueOnce(query(counter(policy.limit + 1)));
    expect(await consumeRateLimit(policy, ipClient, NOW_MS)).toStrictEqual({
      allowed: false,
      firstRefusal: true,
    });
  });

  it("throws on a second duplicate key error instead of retrying again", async () => {
    findOneAndUpdate.mockReturnValue(query(duplicateKeyError()));
    await expect(consumeRateLimit(policy, ipClient, NOW_MS)).rejects.toMatchObject({ code: 11000 });
    expect(findOneAndUpdate).toHaveBeenCalledTimes(2);
  });

  it("throws any other database error without retrying", async () => {
    const error = Object.assign(new Error("not primary"), { code: 10107 });
    findOneAndUpdate.mockReturnValue(query(error));
    await expect(consumeRateLimit(policy, ipClient, NOW_MS)).rejects.toBe(error);
    expect(findOneAndUpdate).toHaveBeenCalledTimes(1);
  });

  it("throws when the database cannot be reached and does not count", async () => {
    const error = new Error("connect ECONNREFUSED");
    connectDB.mockRejectedValue(error);
    await expect(consumeRateLimit(policy, ipClient, NOW_MS)).rejects.toBe(error);
    expect(findOneAndUpdate).not.toHaveBeenCalled();
  });
});
