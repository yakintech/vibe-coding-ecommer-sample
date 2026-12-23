import { describe, expect, it } from "vitest";
import {
  PROTECTED_PATH_PREFIXES,
  RETURN_TO_PARAM,
  SIGN_IN_PATH,
  isProtectedPath,
  protectedRouteRedirect,
  safeReturnTo,
  signInPath,
} from "./auth-redirect";

/** Reads a sign-in address back into its path and `returnTo` value. */
function parseSignIn(target: string) {
  const url = new URL(target, "http://site.invalid");
  return {
    origin: url.origin,
    pathname: url.pathname,
    returnTo: url.searchParams.get(RETURN_TO_PARAM),
    otherParams: [...url.searchParams.keys()].filter((key) => key !== RETURN_TO_PARAM),
  };
}

describe("isProtectedPath", () => {
  it("protects the account and admin sections", () => {
    expect([...PROTECTED_PATH_PREFIXES]).toStrictEqual(["/hesabim", "/admin"]);
  });

  it.each([
    ["/hesabim", true],
    ["/hesabim/", true],
    ["/hesabim/siparisler", true],
    ["/hesabim/siparisler/64b7f0c2a1d2e3f4a5b6c7d8", true],
    ["/admin", true],
    ["/admin/urunler", true],
    ["/hesabimda", false],
    ["/hesabim-ayarlari", false],
    ["/adminler", false],
    ["/administrator", false],
    ["/", false],
    ["/urun/siyah-tisort", false],
    ["/giris", false],
    ["/sepet", false],
    ["/x/hesabim", false],
  ])("%s -> %s", (pathname, expected) => {
    expect(isProtectedPath(pathname)).toBe(expected);
  });
});

describe("safeReturnTo", () => {
  it.each([
    ["a plain path", "/hesabim", "/hesabim"],
    ["the root", "/", "/"],
    ["a path with a query", "/hesabim/siparisler?durum=acik&sayfa=2", "/hesabim/siparisler?durum=acik&sayfa=2"],
    ["a path with a hash", "/hesabim#adresler", "/hesabim#adresler"],
    ["a path with a query and a hash", "/admin/urunler?q=tisort#liste", "/admin/urunler?q=tisort#liste"],
  ])("keeps %s", (_label, value, expected) => {
    expect(safeReturnTo(value)).toBe(expected);
  });

  it("keeps a path with Turkish characters on this site", () => {
    const result = safeReturnTo("/ara?q=çorap ışık");
    expect(result).not.toBeNull();
    const url = new URL(result as string, "http://site.invalid");
    expect(url.origin).toBe("http://site.invalid");
    expect(url.pathname).toBe("/ara");
    expect(url.searchParams.get("q")).toBe("çorap ışık");
  });

  it.each([
    ["a number", 42],
    ["null", null],
    ["undefined", undefined],
    ["an array", ["/hesabim"]],
    ["an operator object", { $ne: null }],
    ["an object that prints as a path", { toString: () => "/hesabim" }],
    ["an empty string", ""],
    ["a very long path", `/${"a".repeat(10_000)}`],
    ["a relative path", "hesabim"],
    ["a dot path", "./hesabim"],
    ["an absolute https URL", "https://evil.example/hesabim"],
    ["an absolute http URL", "http://evil.example"],
    ["a javascript URL", "javascript:alert(1)"],
    ["a data URL", "data:text/html,<script>alert(1)</script>"],
    ["a protocol-relative URL", "//evil.example"],
    ["a protocol-relative URL with a path", "//evil.example/hesabim"],
    ["a slash followed by a backslash", "/\\evil.example"],
    ["a backslash inside the path", "/hesabim\\..\\..\\evil"],
    ["a tab after the slash", "/\t/evil.example"],
    ["a newline after the slash", "/\n/evil.example"],
    ["a carriage return inside", "/hesabim\r\nSet-Cookie: x=1"],
    ["a NUL character", "/hesabim\u0000"],
    ["a dot segment that normalizes to //", "/.//evil.example"],
    ["a parent segment that normalizes to //", "/..//evil.example"],
    ["a leading space", " /hesabim"],
  ])("refuses %s", (_label, value) => {
    expect(safeReturnTo(value)).toBeNull();
  });

  it("never returns a value that leaves the site", () => {
    const tricky = ["/.//evil.example", "/..//evil.example", "/./..//evil.example/x", "/a/..//evil.example"];
    for (const value of tricky) {
      const result = safeReturnTo(value);
      if (result === null) continue;
      expect(result.startsWith("//")).toBe(false);
      expect(new URL(result, "http://site.invalid").origin).toBe("http://site.invalid");
    }
  });
});

describe("signInPath", () => {
  it("is the bare sign-in page without a returnTo", () => {
    expect(SIGN_IN_PATH).toBe("/giris");
    expect(signInPath()).toBe("/giris");
  });

  it("carries a safe returnTo, query and hash included", () => {
    const target = signInPath("/hesabim/siparisler?durum=acik&sayfa=2#son");
    expect(parseSignIn(target)).toStrictEqual({
      origin: "http://site.invalid",
      pathname: "/giris",
      returnTo: "/hesabim/siparisler?durum=acik&sayfa=2#son",
      otherParams: [],
    });
    // The returnTo's own query and hash belong to the parameter, not to the sign-in address.
    expect(new URL(target, "http://site.invalid").hash).toBe("");
  });

  it.each([
    ["a protocol-relative URL", "//evil.example"],
    ["an absolute URL", "https://evil.example"],
    ["a backslash trick", "/\\evil.example"],
    ["a dot segment trick", "/.//evil.example"],
    ["an operator object", { $ne: null }],
    ["an empty string", ""],
  ])("drops %s", (_label, value) => {
    expect(signInPath(value)).toBe("/giris");
  });

  it.each([
    ["the sign-in page", "/giris"],
    ["the sign-in page with a query", "/giris?returnTo=%2Fhesabim"],
    ["the sign-in page with a hash", "/giris#form"],
    ["a page under the sign-in page", "/giris/kod"],
  ])("does not send %s back to itself", (_label, value) => {
    expect(signInPath(value)).toBe("/giris");
  });

  it("keeps a returnTo that only starts with the same letters as the sign-in page", () => {
    expect(parseSignIn(signInPath("/girisimci")).returnTo).toBe("/girisimci");
  });
});

describe("protectedRouteRedirect", () => {
  const request = (overrides: Partial<Parameters<typeof protectedRouteRedirect>[0]> = {}) => ({
    method: "GET",
    pathname: "/hesabim",
    search: "",
    hasSessionCookie: false,
    ...overrides,
  });

  it.each([
    ["GET", "/hesabim", "", "/hesabim"],
    ["HEAD", "/hesabim", "", "/hesabim"],
    ["GET", "/hesabim/siparisler", "?durum=acik", "/hesabim/siparisler?durum=acik"],
    ["GET", "/admin", "", "/admin"],
    ["GET", "/admin/urunler", "?sayfa=2&q=%C3%A7orap", "/admin/urunler?sayfa=2&q=%C3%A7orap"],
  ])("sends a %s of %s%s without a session cookie to sign-in", (method, pathname, search, returnTo) => {
    const target = protectedRouteRedirect(request({ method, pathname, search }));
    expect(target).not.toBeNull();
    expect(parseSignIn(target as string)).toStrictEqual({
      origin: "http://site.invalid",
      pathname: "/giris",
      returnTo,
      otherParams: [],
    });
  });

  it.each(["POST", "PUT", "PATCH", "DELETE", "OPTIONS"])(
    "lets a %s through, leaving the check to the action",
    (method) => {
      expect(protectedRouteRedirect(request({ method }))).toBeNull();
    },
  );

  it("lets a request with a session cookie through", () => {
    expect(protectedRouteRedirect(request({ hasSessionCookie: true }))).toBeNull();
    expect(
      protectedRouteRedirect(request({ pathname: "/admin/siparisler", hasSessionCookie: true })),
    ).toBeNull();
  });

  it.each(["/", "/hesabimda", "/adminler", "/urun/siyah-tisort", "/giris", "/sepet"])(
    "lets a request for unprotected %s through",
    (pathname) => {
      expect(protectedRouteRedirect(request({ pathname }))).toBeNull();
    },
  );
});
