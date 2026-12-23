import { describe, expect, it } from "vitest";
import { AUTH_SECRET_MIN_LENGTH, AuthEnvError, readAuthEnv } from "./auth-env";

const SECRET = "Gizli-anahtar-0123456789abcdefghijklmnopqrstuvwxyz";
const SITE_URL = "https://magaza.example.com";

function captureError(run: () => unknown): unknown {
  try {
    run();
  } catch (error) {
    return error;
  }
  return null;
}

describe("readAuthEnv", () => {
  it("returns the secret and the site origin", () => {
    expect(readAuthEnv({ BETTER_AUTH_SECRET: SECRET, NEXT_PUBLIC_SITE_URL: SITE_URL })).toStrictEqual({
      secret: SECRET,
      baseURL: "https://magaza.example.com",
    });
  });

  it.each([
    ["a trailing slash", "https://magaza.example.com/", "https://magaza.example.com"],
    ["a path, query and hash", "https://magaza.example.com/tr/urun?x=1#y", "https://magaza.example.com"],
    ["a local http URL with a port", "http://localhost:3000/", "http://localhost:3000"],
  ])("reduces a site URL with %s to its origin", (_label, siteUrl, origin) => {
    expect(readAuthEnv({ BETTER_AUTH_SECRET: SECRET, NEXT_PUBLIC_SITE_URL: siteUrl }).baseURL).toBe(origin);
  });

  it("accepts a secret of exactly the minimum length", () => {
    const secret = "k".repeat(AUTH_SECRET_MIN_LENGTH);
    expect(AUTH_SECRET_MIN_LENGTH).toBeGreaterThanOrEqual(32);
    expect(readAuthEnv({ BETTER_AUTH_SECRET: secret, NEXT_PUBLIC_SITE_URL: SITE_URL }).secret).toBe(secret);
  });

  it.each([
    ["missing", undefined],
    ["empty", ""],
    ["one character short", "k".repeat(AUTH_SECRET_MIN_LENGTH - 1)],
    ["short", "Kisa-sir-12345"],
  ])("throws when the secret is %s, without quoting it", (_label, secret) => {
    const error = captureError(() =>
      readAuthEnv({ BETTER_AUTH_SECRET: secret, NEXT_PUBLIC_SITE_URL: SITE_URL }),
    );
    expect(error).toBeInstanceOf(AuthEnvError);
    expect((error as Error).name).toBe("AuthEnvError");
    if (secret) expect((error as Error).message).not.toContain(secret);
  });

  it.each([
    ["missing", undefined],
    ["empty", ""],
    ["not a URL", "gizli-host-degeri"],
    ["an ftp URL", "ftp://gizli-host.internal"],
    ["a javascript URL", "javascript:alert('gizli')"],
    ["a mailto URL", "mailto:gizli@example.com"],
    ["a file URL", "file:///etc/gizli"],
  ])("throws when the site URL is %s, without quoting it", (_label, siteUrl) => {
    const error = captureError(() =>
      readAuthEnv({ BETTER_AUTH_SECRET: SECRET, NEXT_PUBLIC_SITE_URL: siteUrl }),
    );
    expect(error).toBeInstanceOf(AuthEnvError);
    const message = (error as Error).message;
    expect(message).not.toContain(SECRET);
    if (siteUrl) {
      expect(message).not.toContain(siteUrl);
      expect(message).not.toContain("gizli");
    }
  });

  it("does not quote the secret when the site URL is the problem", () => {
    const error = captureError(() => readAuthEnv({ BETTER_AUTH_SECRET: SECRET }));
    expect(error).toBeInstanceOf(AuthEnvError);
    expect((error as Error).message).not.toContain(SECRET);
  });
});
