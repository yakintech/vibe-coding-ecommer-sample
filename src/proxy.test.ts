import { NextRequest } from "next/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { sessionCookieName } from "@/lib/auth-cookies";
import { PROTECTED_PATH_PREFIXES } from "@/lib/auth-redirect";
import { config, proxy } from "./proxy";

const SITE = "https://magaza.example.com";

function request(path: string, init: { method?: string; cookie?: string } = {}) {
  return new NextRequest(`${SITE}${path}`, {
    method: init.method ?? "GET",
    headers: init.cookie ? { cookie: init.cookie } : {},
  });
}

function redirectTarget(response: Response): URL | null {
  const location = response.headers.get("location");
  return location === null ? null : new URL(location);
}

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("proxy", () => {
  it("sends a page load under a protected section without a session cookie to sign-in", () => {
    const response = proxy(request("/hesabim/siparisler?durum=acik"));

    expect(response.status).toBeGreaterThanOrEqual(300);
    expect(response.status).toBeLessThan(400);
    const target = redirectTarget(response);
    expect(target?.origin).toBe(SITE);
    expect(target?.pathname).toBe("/giris");
    expect(target?.searchParams.get("returnTo")).toBe("/hesabim/siparisler?durum=acik");
  });

  it("lets a page load with the session cookie through", () => {
    const response = proxy(request("/hesabim", { cookie: `${sessionCookieName(false)}=abc.def` }));
    expect(redirectTarget(response)).toBeNull();
    expect(response.headers.get("x-middleware-next")).toBe("1");
  });

  it("lets a POST without a cookie through, leaving the check to the action", () => {
    const response = proxy(request("/admin/urunler", { method: "POST" }));
    expect(redirectTarget(response)).toBeNull();
  });

  it("looks for the __Host- session cookie in production", () => {
    vi.stubEnv("NODE_ENV", "production");

    const withHostCookie = proxy(request("/admin", { cookie: `${sessionCookieName(true)}=abc.def` }));
    expect(redirectTarget(withHostCookie)).toBeNull();

    const withDevCookie = proxy(request("/admin", { cookie: `${sessionCookieName(false)}=abc.def` }));
    expect(redirectTarget(withDevCookie)?.pathname).toBe("/giris");
  });

  it("runs on every protected section and the pages under it", () => {
    expect(config.matcher).toStrictEqual(PROTECTED_PATH_PREFIXES.map((prefix) => `${prefix}/:path*`));
  });
});
