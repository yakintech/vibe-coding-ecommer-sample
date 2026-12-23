import { describe, expect, it } from "vitest";
import { authCookieAttributes, authCookiePrefix, sessionCookieName } from "./auth-cookies";

describe("sessionCookieName", () => {
  it("starts with __Host- in production", () => {
    const name = sessionCookieName(true);
    expect(name.startsWith("__Host-")).toBe(true);
    expect(name).not.toContain("__Secure-");
    expect(name.startsWith(authCookiePrefix(true))).toBe(true);
  });

  it("has no __Host- or __Secure- prefix in development", () => {
    const name = sessionCookieName(false);
    expect(name).not.toMatch(/^__(Host|Secure)-/);
    expect(name.startsWith(authCookiePrefix(false))).toBe(true);
  });

  it("differs only by the __Host- prefix between environments", () => {
    expect(sessionCookieName(true)).toBe(`__Host-${sessionCookieName(false)}`);
  });
});

describe("authCookieAttributes", () => {
  it("is HttpOnly, Secure, SameSite=Lax and Path=/ in production, without a Domain", () => {
    expect(authCookieAttributes(true)).toStrictEqual({
      httpOnly: true,
      secure: true,
      sameSite: "lax",
      path: "/",
    });
  });

  it("is HttpOnly, SameSite=Lax and Path=/ without Secure in development", () => {
    expect(authCookieAttributes(false)).toStrictEqual({
      httpOnly: true,
      secure: false,
      sameSite: "lax",
      path: "/",
    });
  });
});
