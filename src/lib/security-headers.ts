// Loaded by next.config.ts, so this module must stay free of `server-only`,
// `next/*` and path aliases: the config loader resolves none of them.

export type SecurityHeadersEnv = "development" | "production";

export type HeaderEntry = { key: string; value: string };

/** Two years; the rules ask for at least one. */
const HSTS_MAX_AGE_SECONDS = 63_072_000;

/**
 * Browser features the store does not use. Each one is switched off for this
 * page and every frame inside it. A feature the store starts to use (e.g. a
 * payment provider that needs `payment`) must be removed from this list.
 */
const DISABLED_FEATURES = [
  "accelerometer",
  "autoplay",
  "camera",
  "display-capture",
  "encrypted-media",
  "fullscreen",
  "geolocation",
  "gyroscope",
  "magnetometer",
  "microphone",
  "midi",
  "payment",
  "picture-in-picture",
  "publickey-credentials-get",
  "screen-wake-lock",
  "usb",
  "xr-spatial-tracking",
] as const;

/**
 * Builds the static Content-Security-Policy. Cache Components serve a
 * prerendered shell, so a per-request nonce is not possible; Next.js inline
 * scripts and styles need `'unsafe-inline'` instead. `'unsafe-eval'` is only
 * allowed in development, where React uses `eval` for its debugging stacks.
 */
export function buildContentSecurityPolicy(env: SecurityHeadersEnv): string {
  const scriptSrc = ["'self'", "'unsafe-inline'"];
  if (env === "development") scriptSrc.push("'unsafe-eval'");

  const directives: [string, string[]][] = [
    ["default-src", ["'self'"]],
    ["script-src", scriptSrc],
    ["style-src", ["'self'", "'unsafe-inline'"]],
    ["img-src", ["'self'", "blob:", "data:"]],
    ["font-src", ["'self'"]],
    ["object-src", ["'none'"]],
    ["base-uri", ["'self'"]],
    ["form-action", ["'self'"]],
    ["frame-ancestors", ["'none'"]],
  ];

  return directives.map(([name, sources]) => `${name} ${sources.join(" ")}`).join("; ");
}

/**
 * Security headers sent with every response. `Strict-Transport-Security` is
 * production-only: in development the site is served over plain HTTP on
 * localhost, and pinning HTTPS there would break other local projects.
 */
export function buildSecurityHeaders(env: SecurityHeadersEnv): HeaderEntry[] {
  const headers: HeaderEntry[] = [
    { key: "Content-Security-Policy", value: buildContentSecurityPolicy(env) },
    { key: "X-Content-Type-Options", value: "nosniff" },
    { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
    {
      key: "Permissions-Policy",
      value: DISABLED_FEATURES.map((feature) => `${feature}=()`).join(", "),
    },
  ];

  if (env === "production") {
    headers.push({
      key: "Strict-Transport-Security",
      value: `max-age=${HSTS_MAX_AGE_SECONDS}; includeSubDomains`,
    });
  }

  return headers;
}

/**
 * Maps `NODE_ENV` to a headers environment. Anything other than
 * `"development"` (including a missing value) gets the stricter production
 * headers.
 */
export function securityHeadersEnv(nodeEnv: string | undefined): SecurityHeadersEnv {
  return nodeEnv === "development" ? "development" : "production";
}
