import { afterEach, describe, expect, it, vi } from "vitest";
import nextConfig from "../../next.config";
import {
  buildContentSecurityPolicy,
  buildSecurityHeaders,
  securityHeadersEnv,
  type HeaderEntry,
  type SecurityHeadersEnv,
} from "./security-headers";

const ONE_YEAR_SECONDS = 31_536_000;
const ENVS: SecurityHeadersEnv[] = ["development", "production"];

/** Splits a CSP string into directive name -> source list. */
function parseCsp(csp: string): Map<string, string[]> {
  const directives = new Map<string, string[]>();
  for (const part of csp.split(";")) {
    const [name, ...sources] = part.trim().split(/\s+/);
    if (!name) continue;
    // A repeated directive is ignored by browsers; record it to fail loudly.
    if (directives.has(name)) throw new Error(`duplicate CSP directive: ${name}`);
    directives.set(name.toLowerCase(), sources);
  }
  return directives;
}

function headerValue(headers: HeaderEntry[], key: string): string | undefined {
  const matches = headers.filter((h) => h.key.toLowerCase() === key.toLowerCase());
  expect(matches.length).toBeLessThanOrEqual(1);
  return matches[0]?.value;
}

/** Splits a Permissions-Policy string into feature -> allowlist. */
function parsePermissionsPolicy(value: string): Map<string, string> {
  const features = new Map<string, string>();
  for (const part of value.split(",")) {
    const [feature, allowlist] = part.trim().split("=");
    features.set(feature, allowlist);
  }
  return features;
}

describe("buildContentSecurityPolicy", () => {
  it.each(ENVS)("contains every mandatory directive with its exact sources in %s", (env) => {
    const csp = parseCsp(buildContentSecurityPolicy(env));

    expect(csp.get("default-src")).toEqual(["'self'"]);
    expect(csp.get("object-src")).toEqual(["'none'"]);
    expect(csp.get("base-uri")).toEqual(["'self'"]);
    expect(csp.get("form-action")).toEqual(["'self'"]);
    expect(csp.get("frame-ancestors")).toEqual(["'none'"]);
  });

  it.each(ENVS)("never grants a blanket scheme or wildcard source in %s", (env) => {
    const csp = parseCsp(buildContentSecurityPolicy(env));
    const sources = [...csp.values()].flat();

    expect(sources.length).toBeGreaterThan(0);
    for (const source of sources) {
      expect(source).not.toContain("*");
      expect(["https:", "http:", "ws:", "wss:"]).not.toContain(source.toLowerCase());
    }
  });

  it("leaves 'unsafe-eval' out of every production directive", () => {
    const csp = buildContentSecurityPolicy("production");

    expect(csp).not.toContain("unsafe-eval");
    expect(csp).not.toContain("wasm-unsafe-eval");
  });

  it("allows 'unsafe-eval' only in development script-src", () => {
    const csp = parseCsp(buildContentSecurityPolicy("development"));

    for (const [name, sources] of csp) {
      if (name !== "script-src") expect(sources).not.toContain("'unsafe-eval'");
    }
  });

  it("is a single header line with no CR/LF that could split the header", () => {
    for (const env of ENVS) {
      expect(buildContentSecurityPolicy(env)).not.toMatch(/[\r\n]/);
    }
  });
});

describe("buildSecurityHeaders", () => {
  it.each(ENVS)("sends the always-on security headers in %s", (env) => {
    const headers = buildSecurityHeaders(env);

    expect(headerValue(headers, "Content-Security-Policy")).toBe(buildContentSecurityPolicy(env));
    expect(headerValue(headers, "X-Content-Type-Options")).toBe("nosniff");
    expect(headerValue(headers, "Referrer-Policy")).toBe("strict-origin-when-cross-origin");
    expect(headerValue(headers, "Permissions-Policy")).toBeDefined();
  });

  it.each(ENVS)("never sends the same header twice in %s", (env) => {
    const keys = buildSecurityHeaders(env).map((h) => h.key.toLowerCase());

    expect(new Set(keys).size).toBe(keys.length);
  });

  it.each(ENVS)("emits values without CR/LF in %s", (env) => {
    for (const { key, value } of buildSecurityHeaders(env)) {
      expect(key).not.toMatch(/[\r\n]/);
      expect(value).not.toMatch(/[\r\n]/);
    }
  });

  it.each(ENVS)("switches off camera, microphone and geolocation in %s", (env) => {
    const policy = parsePermissionsPolicy(
      headerValue(buildSecurityHeaders(env), "Permissions-Policy") ?? "",
    );

    expect(policy.get("camera")).toBe("()");
    expect(policy.get("microphone")).toBe("()");
    expect(policy.get("geolocation")).toBe("()");
  });

  it.each(ENVS)("disables every listed feature rather than allowing it in %s", (env) => {
    const policy = parsePermissionsPolicy(
      headerValue(buildSecurityHeaders(env), "Permissions-Policy") ?? "",
    );

    expect(policy.size).toBeGreaterThan(0);
    for (const [feature, allowlist] of policy) {
      expect(feature).toMatch(/^[a-z-]+$/);
      expect(allowlist).toBe("()");
    }
  });

  it("sends Strict-Transport-Security in production for at least a year with subdomains", () => {
    const hsts = headerValue(buildSecurityHeaders("production"), "Strict-Transport-Security");
    expect(hsts).toBeDefined();

    const parts = (hsts ?? "").split(";").map((p) => p.trim());
    const maxAge = parts.find((p) => p.toLowerCase().startsWith("max-age="));
    expect(maxAge).toBeDefined();
    const seconds = Number((maxAge ?? "").slice("max-age=".length));

    expect(Number.isInteger(seconds)).toBe(true);
    expect(seconds).toBeGreaterThanOrEqual(ONE_YEAR_SECONDS);
    expect(parts.map((p) => p.toLowerCase())).toContain("includesubdomains");
  });

  it("does not send Strict-Transport-Security in development", () => {
    expect(headerValue(buildSecurityHeaders("development"), "Strict-Transport-Security")).toBe(
      undefined,
    );
  });

  it("returns exactly the expected header set per environment", () => {
    const keys = (env: SecurityHeadersEnv) => buildSecurityHeaders(env).map((h) => h.key).sort();

    expect(keys("production")).toEqual([
      "Content-Security-Policy",
      "Permissions-Policy",
      "Referrer-Policy",
      "Strict-Transport-Security",
      "X-Content-Type-Options",
    ]);
    expect(keys("development")).toEqual([
      "Content-Security-Policy",
      "Permissions-Policy",
      "Referrer-Policy",
      "X-Content-Type-Options",
    ]);
  });
});

describe("securityHeadersEnv", () => {
  it.each<[string, string | undefined, SecurityHeadersEnv]>([
    ["exact development", "development", "development"],
    ["production", "production", "production"],
    ["test", "test", "production"],
    ["missing NODE_ENV", undefined, "production"],
    ["empty string", "", "production"],
    ["uppercase Development", "Development", "production"],
    ["development with surrounding spaces", " development ", "production"],
    ["unknown value", "staging", "production"],
  ])("maps %s to %s headers", (_label, nodeEnv, expected) => {
    expect(securityHeadersEnv(nodeEnv)).toBe(expected);
  });
});

describe("next.config headers wiring", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("turns off the X-Powered-By header", () => {
    expect(nextConfig.poweredByHeader).toBe(false);
  });

  it.each<[string, string | undefined, SecurityHeadersEnv]>([
    ["production", "production", "production"],
    ["development", "development", "development"],
    ["test", "test", "production"],
    ["missing NODE_ENV", undefined, "production"],
  ])("applies the %s header set to every path", async (_label, nodeEnv, expectedEnv) => {
    vi.stubEnv("NODE_ENV", nodeEnv);

    const rules = await nextConfig.headers?.();

    expect(rules).toEqual([
      { source: "/(.*)", headers: buildSecurityHeaders(expectedEnv) },
    ]);
  });
});
