import { createHmac } from "node:crypto";
import { inspect } from "node:util";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { headers, cookies, consumeRateLimit, connectDB, findOneAndUpdate } = vi.hoisted(() => ({
  headers: vi.fn(),
  cookies: vi.fn(),
  consumeRateLimit: vi.fn(),
  connectDB: vi.fn(),
  findOneAndUpdate: vi.fn(),
}));

vi.mock("next/headers", () => ({ headers, cookies }));
vi.mock("@/lib/services/rate-limit", () => ({ consumeRateLimit }));
// Only reached by the tests that run the real counter service (see `useRealService`).
vi.mock("@/lib/db/connect", () => ({ connectDB }));
vi.mock("@/lib/db/models/rate-limit", () => ({ RateLimitModel: { findOneAndUpdate } }));

import { ADD_TO_CART_RATE_LIMIT, MIN_RATE_LIMIT_SECRET_LENGTH } from "@/lib/rate-limit";
import { checkAddToCartRateLimit } from "./cart-rate-limit";

const IP = "203.0.113.7";
/** 44 characters, the length `openssl rand -base64 32` gives. */
const SECRET = "Zm9vYmFyLXJhdGUtbGltaXQtc2VjcmV0LWZvci10ZXN0cw==";
const IP_HASH = createHmac("sha256", SECRET).update(IP).digest("hex");

const consoleSpies: ReturnType<typeof vi.spyOn>[] = [];

function requestWith(fields: Record<string, string>) {
  headers.mockResolvedValue(new Headers(fields));
}

/** The client the request was counted against; also checks the policy. */
function countedClient(): unknown {
  expect(consumeRateLimit).toHaveBeenCalledTimes(1);
  expect(consumeRateLimit.mock.calls[0][0]).toStrictEqual(ADD_TO_CART_RATE_LIMIT);
  return consumeRateLimit.mock.calls[0][1];
}

function serverLog(): string {
  return consoleSpies
    .flatMap((spy) => spy.mock.calls as unknown[][])
    .map((args) =>
      args.map((arg) => (typeof arg === "string" ? arg : inspect(arg, { depth: 6 }))).join(" "),
    )
    .join("\n");
}

/** Every console line parsed as JSON; fails if one is not JSON. */
function loggedEntries(): unknown[] {
  return consoleSpies
    .flatMap((spy) => spy.mock.calls as unknown[][])
    .map((args) => {
      expect(args).toHaveLength(1);
      expect(typeof args[0]).toBe("string");
      return JSON.parse(args[0] as string) as unknown;
    });
}

beforeEach(() => {
  vi.resetAllMocks();
  requestWith({ "do-connecting-ip": IP });
  consumeRateLimit.mockResolvedValue({ allowed: true, firstRefusal: false });
  consoleSpies.length = 0;
  for (const method of ["log", "info", "warn", "error", "debug"] as const) {
    consoleSpies.push(vi.spyOn(console, method).mockImplementation(() => {}));
  }
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("checkAddToCartRateLimit client", () => {
  it("counts the request against the IP in do-connecting-ip under the add-to-cart policy", async () => {
    expect(await checkAddToCartRateLimit()).toBe("allowed");
    expect(countedClient()).toStrictEqual({ kind: "ip", ip: IP });
  });

  it("ignores x-forwarded-for and other client-written headers when do-connecting-ip is present", async () => {
    requestWith({
      "x-forwarded-for": "198.51.100.1, 198.51.100.2",
      "x-real-ip": "198.51.100.3",
      forwarded: "for=198.51.100.4",
      "do-connecting-ip": IP,
    });
    await checkAddToCartRateLimit();
    expect(countedClient()).toStrictEqual({ kind: "ip", ip: IP });
  });

  it("does not fall back to x-forwarded-for in production when do-connecting-ip is missing", async () => {
    vi.stubEnv("NODE_ENV", "production");
    requestWith({ "x-forwarded-for": "198.51.100.1", "x-real-ip": "198.51.100.3" });
    await checkAddToCartRateLimit();
    expect(countedClient()).toStrictEqual({ kind: "unknown" });
  });

  it.each([
    ["a list", "1.1.1.1, 2.2.2.2"],
    ["a port", "203.0.113.7:8080"],
    ["brackets", "[2001:db8::1]"],
    ["a zone id", "fe80::1%eth0"],
    ["garbage", "garbage"],
    ["an over-long value", "9".repeat(300)],
  ])("puts a production request whose header holds %s in the unknown bucket", async (_label, value) => {
    vi.stubEnv("NODE_ENV", "production");
    requestWith({ "do-connecting-ip": value });
    await checkAddToCartRateLimit();
    expect(countedClient()).toStrictEqual({ kind: "unknown" });
  });

  it("uses the local bucket in development when the header is missing", async () => {
    vi.stubEnv("NODE_ENV", "development");
    requestWith({ "x-forwarded-for": "198.51.100.1" });
    await checkAddToCartRateLimit();
    expect(countedClient()).toStrictEqual({ kind: "local" });
  });

  it("counts an IPv4-mapped IPv6 header as the IPv4 address", async () => {
    requestWith({ "do-connecting-ip": "::ffff:203.0.113.7" });
    await checkAddToCartRateLimit();
    expect(countedClient()).toStrictEqual({ kind: "ip", ip: IP });
  });

  it("counts an IPv6 header against its canonical /64 prefix", async () => {
    requestWith({ "do-connecting-ip": " 2001:DB8:0:0:0:0:0:1 " });
    await checkAddToCartRateLimit();
    expect(countedClient()).toStrictEqual({ kind: "ip", ip: "2001:db8::/64" });
  });

  it("counts two IPv6 addresses in the same /64 against the same bucket", async () => {
    requestWith({ "do-connecting-ip": "2001:db8:1:2:3:4:5:6" });
    await checkAddToCartRateLimit();
    requestWith({ "do-connecting-ip": "2001:db8:1:2:ffff::1" });
    await checkAddToCartRateLimit();
    expect(consumeRateLimit.mock.calls.map((call) => call[1])).toStrictEqual([
      { kind: "ip", ip: "2001:db8:1:2::/64" },
      { kind: "ip", ip: "2001:db8:1:2::/64" },
    ]);
  });

  it("does not touch the cookies", async () => {
    await checkAddToCartRateLimit();
    expect(cookies).not.toHaveBeenCalled();
  });
});

describe("checkAddToCartRateLimit outcome", () => {
  it("answers allowed and logs nothing when the counter is within the limit", async () => {
    expect(await checkAddToCartRateLimit()).toBe("allowed");
    expect(serverLog()).toBe("");
  });

  it("answers limited and logs only the bucket kind on the first refusal of a window", async () => {
    consumeRateLimit.mockResolvedValue({ allowed: false, firstRefusal: true });

    expect(await checkAddToCartRateLimit()).toBe("limited");
    expect(loggedEntries()).toStrictEqual([{ event: "cart.add.rate_limited", client: "ip" }]);
    expect(serverLog()).not.toContain(IP);
    expect(serverLog()).not.toContain(IP_HASH);
  });

  it("logs the unknown bucket kind for a limited production request without a header", async () => {
    vi.stubEnv("NODE_ENV", "production");
    requestWith({});
    consumeRateLimit.mockResolvedValue({ allowed: false, firstRefusal: true });

    expect(await checkAddToCartRateLimit()).toBe("limited");
    expect(loggedEntries()).toStrictEqual([{ event: "cart.add.rate_limited", client: "unknown" }]);
  });

  it("answers limited without logging a later refusal in the same window", async () => {
    consumeRateLimit.mockResolvedValue({ allowed: false, firstRefusal: false });

    expect(await checkAddToCartRateLimit()).toBe("limited");
    expect(serverLog()).toBe("");
  });

  it("logs a run of refusals in one window once", async () => {
    consumeRateLimit
      .mockResolvedValueOnce({ allowed: false, firstRefusal: true })
      .mockResolvedValueOnce({ allowed: false, firstRefusal: false })
      .mockResolvedValueOnce({ allowed: false, firstRefusal: false });

    expect(await checkAddToCartRateLimit()).toBe("limited");
    expect(await checkAddToCartRateLimit()).toBe("limited");
    expect(await checkAddToCartRateLimit()).toBe("limited");
    expect(loggedEntries()).toStrictEqual([{ event: "cart.add.rate_limited", client: "ip" }]);
  });

  it("fails closed when the counter cannot be written, logging only the error name and code", async () => {
    const error = new Error(
      `E11000 duplicate key error dup key: { key: "cart-add:ip:${IP_HASH}" } ${IP} mongodb://app:s3cret@db.internal:27017`,
    );
    error.name = "MongoServerError";
    consumeRateLimit.mockRejectedValue(Object.assign(error, { code: 11000 }));

    expect(await checkAddToCartRateLimit()).toBe("failed");
    expect(loggedEntries()).toStrictEqual([
      { event: "cart.add.rate_limit_failed", errorName: "MongoServerError", errorCode: 11000 },
    ]);
    const logged = serverLog();
    expect(logged).not.toContain("E11000");
    expect(logged).not.toContain(IP);
    expect(logged).not.toContain(IP_HASH);
    expect(logged).not.toContain("mongodb://");
  });

  it("fails closed without counting when the request headers cannot be read", async () => {
    headers.mockRejectedValue(new Error("headers() called outside a request scope"));

    expect(await checkAddToCartRateLimit()).toBe("failed");
    expect(consumeRateLimit).not.toHaveBeenCalled();
    expect(loggedEntries()).toStrictEqual([
      { event: "cart.add.rate_limit_failed", errorName: "Error" },
    ]);
  });

  it.each([
    ["undefined", undefined],
    ["an empty object", {}],
  ])("never answers allowed when the counter returns %s", async (_label, result) => {
    consumeRateLimit.mockResolvedValue(result);
    expect(await checkAddToCartRateLimit()).not.toBe("allowed");
  });
});

describe("checkAddToCartRateLimit with the real counter service", () => {
  /** A Mongoose query stand-in: `.select().lean()` resolves to the counter. */
  function counterQuery(count: number) {
    const chain = {
      select: () => chain,
      lean: () => Promise.resolve({ _id: "65f000000000000000000001", count }),
    };
    return chain;
  }

  beforeEach(async () => {
    const actual = await vi.importActual<typeof import("@/lib/services/rate-limit")>(
      "@/lib/services/rate-limit",
    );
    consumeRateLimit.mockImplementation(actual.consumeRateLimit);
    connectDB.mockResolvedValue(undefined);
    findOneAndUpdate.mockReturnValue(counterQuery(1));
  });

  it("counts an IP client under the HMAC of its address with RATE_LIMIT_SECRET", async () => {
    vi.stubEnv("RATE_LIMIT_SECRET", SECRET);

    expect(await checkAddToCartRateLimit()).toBe("allowed");
    expect(findOneAndUpdate.mock.calls[0][0].key).toBe(`cart-add:ip:${IP_HASH}`);
  });

  it.each([
    ["missing", undefined],
    ["empty", ""],
    ["only whitespace", " ".repeat(40)],
    ["too short", "s".repeat(MIN_RATE_LIMIT_SECRET_LENGTH - 1)],
  ])("fails closed without writing a counter when the secret is %s", async (_label, value) => {
    vi.stubEnv("RATE_LIMIT_SECRET", value);
    requestWith({ "do-connecting-ip": IP });

    expect(await checkAddToCartRateLimit()).toBe("failed");
    expect(connectDB).not.toHaveBeenCalled();
    expect(findOneAndUpdate).not.toHaveBeenCalled();
    expect(cookies).not.toHaveBeenCalled();
    expect(loggedEntries()).toStrictEqual([
      { event: "cart.add.rate_limit_failed", errorName: "Error" },
    ]);
    const logged = serverLog();
    expect(logged).not.toContain(IP);
    expect(logged).not.toContain("RATE_LIMIT_SECRET");
    expect(logged).not.toContain("s".repeat(MIN_RATE_LIMIT_SECRET_LENGTH - 1));
  });

  it("does not need the secret for the shared unknown bucket in production", async () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("RATE_LIMIT_SECRET", undefined);
    requestWith({});

    expect(await checkAddToCartRateLimit()).toBe("allowed");
    expect(findOneAndUpdate.mock.calls[0][0].key).toBe("cart-add:unknown");
  });

  it("does not need the secret for the local bucket in development", async () => {
    vi.stubEnv("NODE_ENV", "development");
    vi.stubEnv("RATE_LIMIT_SECRET", undefined);
    requestWith({});

    expect(await checkAddToCartRateLimit()).toBe("allowed");
    expect(findOneAndUpdate.mock.calls[0][0].key).toBe("cart-add:local");
  });

  it.each([
    ["at the limit", ADD_TO_CART_RATE_LIMIT.limit, "allowed", 0],
    ["on the first refusal", ADD_TO_CART_RATE_LIMIT.limit + 1, "limited", 1],
    ["on a later refusal", ADD_TO_CART_RATE_LIMIT.limit + 2, "limited", 0],
  ])("answers a count %s with %s and %s log lines", async (_label, count, outcome, lines) => {
    vi.stubEnv("RATE_LIMIT_SECRET", SECRET);
    findOneAndUpdate.mockReturnValue(counterQuery(count));

    expect(await checkAddToCartRateLimit()).toBe(outcome);
    expect(loggedEntries()).toHaveLength(lines);
    expect(serverLog()).not.toContain(String(count));
  });
});
