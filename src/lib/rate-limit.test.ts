import { createHash, createHmac } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import {
  ADD_TO_CART_RATE_LIMIT,
  CLIENT_IP_HEADER,
  clientIpBucket,
  isFirstRateLimitRefusal,
  isWithinRateLimit,
  MIN_RATE_LIMIT_SECRET_LENGTH,
  parseClientIp,
  rateLimitClient,
  rateLimitExpiresAt,
  rateLimitKey,
  rateLimitSecret,
  rateLimitWindowStart,
} from "./rate-limit";

const { scope, limit, windowSeconds } = ADD_TO_CART_RATE_LIMIT;
const WINDOW_MS = windowSeconds * 1000;

/** 44 characters, the length `openssl rand -base64 32` gives. */
const SECRET = "Zm9vYmFyLXJhdGUtbGltaXQtc2VjcmV0LWZvci10ZXN0cw==";
const OTHER_SECRET = "b3RoZXItcmF0ZS1saW1pdC1zZWNyZXQtZm9yLXRlc3Rz";

function hmacHex(secret: string, text: string): string {
  return createHmac("sha256", secret).update(text).digest("hex");
}

describe("ADD_TO_CART_RATE_LIMIT", () => {
  it("allows 30 add-to-cart requests per one-minute window under the cart-add scope", () => {
    expect(ADD_TO_CART_RATE_LIMIT).toStrictEqual({ scope: "cart-add", limit: 30, windowSeconds: 60 });
  });

  it("reads the client IP from the do-connecting-ip header only", () => {
    expect(CLIENT_IP_HEADER).toBe("do-connecting-ip");
  });
});

describe("parseClientIp", () => {
  it.each([
    ["an IPv4 address", "203.0.113.7", "203.0.113.7"],
    ["an IPv4 address with surrounding spaces", "  203.0.113.7 \t", "203.0.113.7"],
    ["a compressed IPv6 address", "2001:db8::1", "2001:db8::1"],
    ["an uppercase IPv6 address", "2001:DB8::1", "2001:db8::1"],
    ["a fully written IPv6 address", "2001:0db8:0000:0000:0000:0000:0000:0001", "2001:db8::1"],
    ["an IPv6 address with surrounding spaces", " 2001:db8::1 ", "2001:db8::1"],
    ["the IPv6 loopback", "::1", "::1"],
    ["an IPv4-mapped IPv6 address in dotted form", "::ffff:203.0.113.7", "203.0.113.7"],
    ["an uppercase IPv4-mapped IPv6 address", "::FFFF:203.0.113.7", "203.0.113.7"],
    ["an IPv4-mapped IPv6 address in hex form", "::ffff:cb00:7107", "203.0.113.7"],
    ["a fully written IPv4-mapped IPv6 address", "0:0:0:0:0:ffff:203.0.113.7", "203.0.113.7"],
  ])("accepts %s as its canonical spelling", (_label, raw, expected) => {
    expect(parseClientIp(raw)).toBe(expected);
  });

  it.each([
    ["a missing header (null)", null],
    ["undefined", undefined],
    ["an empty value", ""],
    ["only whitespace", "   "],
    ["a comma-separated list", "1.1.1.1, 2.2.2.2"],
    ["a list without spaces", "1.1.1.1,2.2.2.2"],
    ["two addresses on separate lines", "1.1.1.1\n2.2.2.2"],
    ["an IPv4 address with a port", "203.0.113.7:8080"],
    ["a bracketed IPv6 address", "[2001:db8::1]"],
    ["a bracketed IPv6 address with a port", "[2001:db8::1]:443"],
    ["an IPv6 address with a zone id", "fe80::1%eth0"],
    ["an IPv6 address with a numeric zone id", "fe80::1%1"],
    ["a host name", "example.com"],
    ["garbage", "not-an-ip"],
    ["an IPv4 address with an out-of-range octet", "256.1.1.1"],
    ["an IPv4 address with too few octets", "1.2.3"],
    ["a CIDR range", "203.0.113.0/24"],
    ["an over-long value", "1".repeat(1000)],
    ["an over-long value that ends in an address", `${"0".repeat(60)}:203.0.113.7`],
    ["an operator object", { $ne: null }],
    ["an array with an address", ["203.0.113.7"]],
    ["a number", 3405803783],
  ])("treats %s as no client IP", (_label, raw) => {
    expect(parseClientIp(raw)).toBeNull();
  });
});

describe("rateLimitClient", () => {
  it.each([
    ["production", true],
    ["development", false],
  ])("counts a request with a valid IPv4 header against its address in %s", (_label, isProduction) => {
    expect(rateLimitClient(" 203.0.113.7 ", isProduction)).toStrictEqual({
      kind: "ip",
      ip: "203.0.113.7",
    });
  });

  it.each([
    ["production", true],
    ["development", false],
  ])("counts a request with a valid IPv6 header against its /64 prefix in %s", (_label, isProduction) => {
    expect(rateLimitClient(" 2001:DB8:1:2:3:4:5:6 ", isProduction)).toStrictEqual({
      kind: "ip",
      ip: "2001:db8:1:2::/64",
    });
  });

  it("counts an IPv4-mapped IPv6 header as the IPv4 address, not as a /64 prefix", () => {
    expect(rateLimitClient("::ffff:203.0.113.7", true)).toStrictEqual({
      kind: "ip",
      ip: "203.0.113.7",
    });
  });

  it.each([
    ["missing", null],
    ["undefined", undefined],
    ["a list", "1.1.1.1, 2.2.2.2"],
    ["garbage", "garbage"],
    ["over-long", "a".repeat(200)],
    ["an operator object", { $ne: null }],
  ])("puts a production request whose header is %s in the shared unknown bucket", (_label, raw) => {
    expect(rateLimitClient(raw, true)).toStrictEqual({ kind: "unknown" });
  });

  it.each([
    ["missing", null],
    ["garbage", "garbage"],
  ])("uses the fixed local bucket in development when the header is %s", (_label, raw) => {
    expect(rateLimitClient(raw, false)).toStrictEqual({ kind: "local" });
  });
});

describe("clientIpBucket", () => {
  it.each([
    ["a full IPv6 address", "2001:db8:1:2:3:4:5:6", "2001:db8:1:2::/64"],
    ["a compressed IPv6 address", "2001:db8::1", "2001:db8::/64"],
    ["the IPv6 loopback", "::1", "::/64"],
    ["the unspecified IPv6 address", "::", "::/64"],
    ["an address with no zero groups", "1:2:3:4:5:6:7:8", "1:2:3:4::/64"],
    ["an address compressed inside the prefix", "2001:db8::1:2:3:4", "2001:db8::/64"],
    ["an address with a zero group in the prefix", "2001:db8:0:1::5", "2001:db8:0:1::/64"],
    ["a link-local address", "fe80::1", "fe80::/64"],
    ["an address ending in a zero run", "2001:db8:aaaa:bbbb::", "2001:db8:aaaa:bbbb::/64"],
  ])("counts %s as its canonical /64 prefix", (_label, ip, expected) => {
    expect(clientIpBucket(ip)).toBe(expected);
  });

  it.each([
    ["an IPv4 address", "203.0.113.7"],
    ["the IPv4 loopback", "127.0.0.1"],
  ])("leaves %s as it is", (_label, ip) => {
    expect(clientIpBucket(ip)).toBe(ip);
  });

  it("buckets an IPv4-mapped IPv6 header as the IPv4 address once parsed", () => {
    expect(clientIpBucket(parseClientIp("::ffff:203.0.113.7") as string)).toBe("203.0.113.7");
  });

  it.each([
    ["the interface id", "2001:db8:1:2::1", "2001:db8:1:2:ffff:ffff:ffff:ffff"],
    ["spelling", "2001:DB8:1:2:0:0:0:9", "2001:db8:1:2::abcd"],
  ])("puts two addresses in the same /64 that differ in %s in one bucket", (_label, a, b) => {
    const first = rateLimitClient(a, true);
    const second = rateLimitClient(b, true);
    expect(first).toStrictEqual(second);
    expect(first).toStrictEqual({ kind: "ip", ip: "2001:db8:1:2::/64" });
  });

  it.each([
    ["the fourth group", "2001:db8:1:2::1", "2001:db8:1:3::1"],
    ["the first group", "2001:db8:1:2::1", "2002:db8:1:2::1"],
  ])("puts two addresses whose /64 differs in %s in different buckets", (_label, a, b) => {
    expect(rateLimitClient(a, true)).not.toStrictEqual(rateLimitClient(b, true));
  });
});

describe("rateLimitSecret", () => {
  const VALID = "s".repeat(MIN_RATE_LIMIT_SECRET_LENGTH);

  it("requires at least 32 characters", () => {
    expect(MIN_RATE_LIMIT_SECRET_LENGTH).toBe(32);
  });

  it("returns the trimmed secret, so a trailing newline keys the same HMAC", () => {
    expect(rateLimitSecret(`  ${SECRET}\n`)).toBe(SECRET);
  });

  it.each([
    ["exactly the minimum length", VALID],
    ["a base64 secret from openssl rand -base64 32", SECRET],
    ["a long secret", "x".repeat(200)],
  ])("accepts %s", (_label, raw) => {
    expect(() => rateLimitSecret(raw)).not.toThrow();
    expect(rateLimitSecret(raw).trim()).toBe(raw.trim());
  });

  it.each([
    ["a missing value", undefined],
    ["null", null],
    ["an empty value", ""],
    ["only whitespace", " ".repeat(40)],
    ["only tabs and newlines", "\t\n".repeat(20)],
    ["one character short", "s".repeat(MIN_RATE_LIMIT_SECRET_LENGTH - 1)],
    ["one character short once surrounding spaces are trimmed", `  ${"s".repeat(MIN_RATE_LIMIT_SECRET_LENGTH - 1)}  `],
    ["a number", 12345678901234567890123456789012345],
    ["an operator object", { $ne: null }],
  ])("throws on %s", (_label, raw) => {
    expect(() => rateLimitSecret(raw)).toThrow(Error);
  });

  it.each([
    ["a short secret", "short-secret-value"],
    ["a secret one character short", "q".repeat(MIN_RATE_LIMIT_SECRET_LENGTH - 1)],
  ])("never quotes the value of %s in the error", (_label, raw) => {
    let message = "";
    try {
      rateLimitSecret(raw);
    } catch (error) {
      message = (error as Error).message;
    }
    expect(message).not.toBe("");
    expect(message).not.toContain(raw);
  });
});

describe("rateLimitKey", () => {
  const readSecret = () => SECRET;

  it("keys an IP by the HMAC-SHA256 hex of its bucket under the secret", () => {
    expect(rateLimitKey(scope, { kind: "ip", ip: "203.0.113.7" }, readSecret)).toBe(
      `cart-add:ip:${hmacHex(SECRET, "203.0.113.7")}`,
    );
  });

  it("is not the plain SHA-256 of the IP", () => {
    const key = rateLimitKey(scope, { kind: "ip", ip: "203.0.113.7" }, readSecret);
    expect(key).not.toBe(`cart-add:ip:${createHash("sha256").update("203.0.113.7").digest("hex")}`);
  });

  it("keys an IPv6 client by the HMAC of its /64 prefix", () => {
    const client = rateLimitClient("2001:db8:1:2:3:4:5:6", true);
    expect(rateLimitKey(scope, client, readSecret)).toBe(
      `cart-add:ip:${hmacHex(SECRET, "2001:db8:1:2::/64")}`,
    );
  });

  it("gives the same IP a different key under a different secret", () => {
    const client = { kind: "ip", ip: "203.0.113.7" } as const;
    const a = rateLimitKey(scope, client, () => SECRET);
    const b = rateLimitKey(scope, client, () => OTHER_SECRET);
    expect(a).not.toBe(b);
    expect(b).toBe(`cart-add:ip:${hmacHex(OTHER_SECRET, "203.0.113.7")}`);
  });

  it.each([
    ["an IPv4 address", "203.0.113.7"],
    ["an IPv6 prefix", "2001:db8:1:2::/64"],
  ])("never holds %s or the secret in clear text", (_label, ip) => {
    const key = rateLimitKey(scope, { kind: "ip", ip }, readSecret);
    expect(key).not.toContain(ip);
    expect(key).not.toContain(SECRET);
    expect(key).toMatch(/^cart-add:ip:[0-9a-f]{64}$/);
  });

  it.each([
    ["case and compression", "2001:DB8:0:0:0:0:0:1", "2001:db8::1", "2001:db8::/64"],
    ["IPv4-mapped IPv6", "::ffff:203.0.113.7", "203.0.113.7", "203.0.113.7"],
    ["hex-form IPv4-mapped IPv6", "::ffff:cb00:7107", "203.0.113.7", "203.0.113.7"],
    ["surrounding whitespace", " 203.0.113.7 ", "203.0.113.7", "203.0.113.7"],
    ["the interface id of one /64", "2001:db8:1:2::1", "2001:db8:1:2::2", "2001:db8:1:2::/64"],
  ])("gives two spellings that differ in %s the same key", (_label, first, second, bucket) => {
    const a = rateLimitKey(scope, rateLimitClient(first, true), readSecret);
    const b = rateLimitKey(scope, rateLimitClient(second, true), readSecret);
    expect(a).toBe(b);
    expect(a).toBe(`cart-add:ip:${hmacHex(SECRET, bucket)}`);
  });

  it.each([
    ["IPv4 addresses", "203.0.113.7", "203.0.113.8"],
    ["IPv6 /64 prefixes", "2001:db8:1:2::1", "2001:db8:1:3::1"],
  ])("gives different %s different keys", (_label, first, second) => {
    expect(rateLimitKey(scope, rateLimitClient(first, true), readSecret)).not.toBe(
      rateLimitKey(scope, rateLimitClient(second, true), readSecret),
    );
  });

  it("propagates a failure to read the secret for an IP client", () => {
    const error = new Error("RATE_LIMIT_SECRET is not set");
    expect(() =>
      rateLimitKey(scope, { kind: "ip", ip: "203.0.113.7" }, () => {
        throw error;
      }),
    ).toThrow(error);
  });

  it.each([
    ["unknown", { kind: "unknown" } as const, "cart-add:unknown"],
    ["local", { kind: "local" } as const, "cart-add:local"],
  ])("uses the fixed %s key without reading the secret", (_label, client, expected) => {
    const read = vi.fn(() => {
      throw new Error("the secret must not be read");
    });
    expect(rateLimitKey(scope, client, read)).toBe(expected);
    expect(read).not.toHaveBeenCalled();
  });
});

describe("rateLimitWindowStart", () => {
  const k = 29_000_000; // an arbitrary whole number of minutes since the epoch

  it.each([
    ["at the start of a window", k * WINDOW_MS, k * WINDOW_MS],
    ["one millisecond into a window", k * WINDOW_MS + 1, k * WINDOW_MS],
    ["in the middle of a window", k * WINDOW_MS + 30_500, k * WINDOW_MS],
    ["one millisecond before the next window", (k + 1) * WINDOW_MS - 1, k * WINDOW_MS],
    ["at the start of the next window", (k + 1) * WINDOW_MS, (k + 1) * WINDOW_MS],
    ["at the epoch", 0, 0],
  ])("aligns a time %s to floor(now / 60s) * 60s", (_label, nowMs, expected) => {
    const start = rateLimitWindowStart(nowMs, windowSeconds);
    expect(start).toBeInstanceOf(Date);
    expect(start.getTime()).toBe(expected);
  });

  it("puts two requests in the same minute in the same window and the next minute in another", () => {
    const base = k * WINDOW_MS;
    const first = rateLimitWindowStart(base + 100, windowSeconds).getTime();
    const second = rateLimitWindowStart(base + 59_900, windowSeconds).getTime();
    const third = rateLimitWindowStart(base + 60_100, windowSeconds).getTime();
    expect(first).toBe(second);
    expect(third).toBe(first + WINDOW_MS);
  });
});

describe("rateLimitExpiresAt", () => {
  it("does not let the TTL index delete a counter before its window has ended", () => {
    const windowStart = new Date(29_000_000 * WINDOW_MS);
    const expiresAt = rateLimitExpiresAt(windowStart, windowSeconds);
    expect(expiresAt).toBeInstanceOf(Date);
    expect(expiresAt.getTime()).toBeGreaterThanOrEqual(windowStart.getTime() + WINDOW_MS);
  });
});

describe("isWithinRateLimit", () => {
  it.each([
    ["the first request", 1, true],
    ["a request below the limit", limit - 1, true],
    ["the request at the limit", limit, true],
    ["the first request over the limit", limit + 1, false],
    ["a request far over the limit", limit * 100, false],
    ["a count of zero", 0, false],
    ["a negative count", -1, false],
    ["a fractional count below the limit", 1.5, false],
    ["NaN", Number.NaN, false],
    ["Infinity", Number.POSITIVE_INFINITY, false],
  ])("treats %s (count %s) as allowed: %s", (_label, count, expected) => {
    expect(isWithinRateLimit(count, limit)).toBe(expected);
  });
});

describe("isFirstRateLimitRefusal", () => {
  it.each([
    ["the first request", 1, false],
    ["the request at the limit", limit, false],
    ["the first request over the limit", limit + 1, true],
    ["the second request over the limit", limit + 2, false],
    ["a request far over the limit", limit * 100, false],
    ["a count of zero", 0, false],
    ["NaN", Number.NaN, false],
  ])("treats %s (count %s) as the first refusal: %s", (_label, count, expected) => {
    expect(isFirstRateLimitRefusal(count, limit)).toBe(expected);
  });
});
