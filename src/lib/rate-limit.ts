import "server-only";
import { createHmac } from "node:crypto";
import { isIP } from "node:net";

/**
 * Fixed-window rate limiting. Everything here is pure: the counter itself is
 * written by `lib/services/rate-limit.ts`, the request header is read by the
 * caller. A window is identified by its start time, so every request in the
 * same window increments the same counter.
 */
export type RateLimitPolicy = {
  /** Namespace of the counter key, e.g. `cart-add`. Lowercase letters and dashes. */
  scope: string;
  /** Requests allowed per window, the request being counted included. */
  limit: number;
  windowSeconds: number;
};

/** 30 add-to-cart requests per client IP per minute. */
export const ADD_TO_CART_RATE_LIMIT: RateLimitPolicy = {
  scope: "cart-add",
  limit: 30,
  windowSeconds: 60,
};

/**
 * DigitalOcean App Platform puts the connecting client's IP here. This is the
 * only header the client IP is read from: `x-forwarded-for` can be written by
 * the client and is never read.
 */
export const CLIENT_IP_HEADER = "do-connecting-ip";

/** The longest textual IP address (an IPv4-mapped IPv6 address). */
const MAX_IP_LENGTH = 45;

/**
 * Who a request is counted against. `ip` holds an IPv4 address or, for IPv6,
 * the address's /64 prefix (`2001:db8:1:2::/64`): one IPv6 subscriber usually
 * holds a whole /64 and could otherwise get a fresh counter for every request.
 * `unknown` is the one shared bucket for every production request without a
 * usable client IP header; `local` is the fixed key used in development, where
 * the header is never set.
 */
export type RateLimitClient =
  | { kind: "ip"; ip: string }
  | { kind: "unknown" }
  | { kind: "local" };

const IPV4_MAPPED = /^::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/;

/**
 * The client IP header comes from outside like any other input. Returns the
 * address in one canonical spelling, or `null` when the value is missing, too
 * long or not a single IPv4/IPv6 literal (a list, a port, brackets or a zone id
 * are all refused). IPv6 is lowercased and compressed; an IPv4-mapped IPv6
 * address becomes the IPv4 address, so both spellings share one counter.
 */
export function parseClientIp(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const value = raw.trim();
  if (value.length === 0 || value.length > MAX_IP_LENGTH) return null;

  const version = isIP(value);
  if (version === 4) return value;
  if (version !== 6 || value.includes("%")) return null;

  let canonical: string;
  try {
    canonical = new URL(`http://[${value}]/`).hostname.slice(1, -1);
  } catch {
    return null;
  }

  const mapped = IPV4_MAPPED.exec(canonical);
  if (mapped) {
    const high = parseInt(mapped[1], 16);
    const low = parseInt(mapped[2], 16);
    return [high >> 8, high & 0xff, low >> 8, low & 0xff].join(".");
  }
  return canonical;
}

/** The eight groups of a canonical (compressed, lowercase) IPv6 address. */
function ipv6Groups(canonical: string): string[] {
  const [head, tail] = canonical.split("::");
  const headGroups = head ? head.split(":") : [];
  if (tail === undefined) return headGroups;
  const tailGroups = tail ? tail.split(":") : [];
  const zeros = Array.from({ length: 8 - headGroups.length - tailGroups.length }, () => "0");
  return [...headGroups, ...zeros, ...tailGroups];
}

/**
 * What an address from `parseClientIp` is counted as: an IPv4 address as it
 * is, an IPv6 address as its /64 prefix in canonical spelling
 * (`2001:db8:1:2:3:4:5:6` -> `2001:db8:1:2::/64`).
 */
export function clientIpBucket(ip: string): string {
  if (!ip.includes(":")) return ip;
  const prefix = `${ipv6Groups(ip).slice(0, 4).join(":")}::`;
  return `${new URL(`http://[${prefix}]/`).hostname.slice(1, -1)}/64`;
}

/**
 * The bucket a request is counted in: its IPv4 address or IPv6 /64 prefix
 * when the header holds a valid IP, otherwise the shared `unknown` bucket in
 * production and `local` in development.
 */
export function rateLimitClient(rawHeader: unknown, isProduction: boolean): RateLimitClient {
  const ip = parseClientIp(rawHeader);
  if (ip !== null) return { kind: "ip", ip: clientIpBucket(ip) };
  return isProduction ? { kind: "unknown" } : { kind: "local" };
}

/** The shortest accepted `RATE_LIMIT_SECRET`. `openssl rand -base64 32` gives 44 characters. */
export const MIN_RATE_LIMIT_SECRET_LENGTH = 32;

/**
 * Checks the `RATE_LIMIT_SECRET` value. Missing, empty or shorter than
 * `MIN_RATE_LIMIT_SECRET_LENGTH` (ignoring surrounding whitespace) throws:
 * there is no default. The error never quotes the value.
 */
export function rateLimitSecret(raw: unknown): string {
  if (typeof raw !== "string" || raw.trim().length === 0) {
    throw new Error(
      "RATE_LIMIT_SECRET is not set. Generate one with `openssl rand -base64 32` and add it to .env.local.",
    );
  }
  const secret = raw.trim();
  if (secret.length < MIN_RATE_LIMIT_SECRET_LENGTH) {
    throw new Error(
      `RATE_LIMIT_SECRET must be at least ${MIN_RATE_LIMIT_SECRET_LENGTH} characters long.`,
    );
  }
  // The trimmed value, so a stray newline from a copied secret keys the same HMAC.
  return secret;
}

/**
 * The counter key. An IP bucket is stored only as its HMAC-SHA256 under
 * `RATE_LIMIT_SECRET`, never in clear text: `cart-add:ip:<64 hex>`. Without
 * the secret, a key cannot be turned back into an address by hashing all
 * 2^32 IPv4 addresses. The fallback buckets are `cart-add:unknown` and
 * `cart-add:local`.
 *
 * `readSecret` is called only for an IP bucket, so the fallback buckets (and
 * local development, which always uses `local`) work without the secret.
 */
export function rateLimitKey(
  scope: string,
  client: RateLimitClient,
  readSecret: () => string,
): string {
  if (client.kind !== "ip") return `${scope}:${client.kind}`;
  const digest = createHmac("sha256", readSecret()).update(client.ip).digest("hex");
  return `${scope}:ip:${digest}`;
}

/** The start of the fixed window `nowMs` falls in. Windows are aligned to the Unix epoch. */
export function rateLimitWindowStart(nowMs: number, windowSeconds: number): Date {
  const windowMs = windowSeconds * 1000;
  return new Date(Math.floor(nowMs / windowMs) * windowMs);
}

/**
 * When the window's counter may be deleted by the TTL index. One extra window
 * past its end, so a database clock running ahead of the app's cannot remove
 * a counter that is still in use. A counter left over is never read again:
 * the next window has a different start.
 */
export function rateLimitExpiresAt(windowStart: Date, windowSeconds: number): Date {
  return new Date(windowStart.getTime() + 2 * windowSeconds * 1000);
}

/** `count` already includes the current request: the `limit`th request passes, the next is refused. */
export function isWithinRateLimit(count: number, limit: number): boolean {
  return Number.isInteger(count) && count >= 1 && count <= limit;
}

/**
 * Whether this is the first refused request of its window. Only that one is
 * logged, so a client hammering the action writes one log line per window,
 * not one per request.
 */
export function isFirstRateLimitRefusal(count: number, limit: number): boolean {
  return count === limit + 1;
}
