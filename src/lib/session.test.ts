import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { headers, redirect, getAuth, getSessionRecord, signOut } = vi.hoisted(() => ({
  headers: vi.fn(),
  redirect: vi.fn(),
  getAuth: vi.fn(),
  getSessionRecord: vi.fn(),
  signOut: vi.fn(),
}));

vi.mock("next/headers", () => ({ headers }));
vi.mock("next/navigation", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/navigation")>()),
  redirect,
}));
// Each call reads the session again; per-render sharing is React's concern.
vi.mock("react", async (importOriginal) => ({
  ...(await importOriginal<typeof import("react")>()),
  cache: <T>(fn: T) => fn,
}));
vi.mock("@/lib/auth", () => ({ getAuth }));

import { getSession, requireUser } from "./session";

const NOW = Date.UTC(2026, 11, 23, 12, 0, 0);
const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;

const USER_ID = "64b7f0c2a1d2e3f4a5b6c7d8";
const EMAIL = "ayse.yilmaz@example.com";
const TOKEN = "SeSsIoNtOkEn-9f8e7d6c5b4a";
const COOKIE = `auth.session_token=${TOKEN}.signature; auth.two_factor=pendingvalue`;

class RedirectCalled extends Error {
  constructor(readonly target: string) {
    super(`redirect to ${target}`);
  }
}

function sessionRecord(overrides: { session?: Record<string, unknown>; user?: Record<string, unknown> } = {}) {
  return {
    session: {
      id: "65a000000000000000000001",
      token: TOKEN,
      userId: USER_ID,
      createdAt: new Date(NOW - HOUR),
      updatedAt: new Date(NOW - HOUR),
      expiresAt: new Date(NOW + 6 * DAY),
      ipAddress: "203.0.113.7",
      userAgent: "Mozilla/5.0",
      twoFactorVerified: true,
      ...overrides.session,
    },
    user: {
      id: USER_ID,
      email: EMAIL,
      name: "Ayşe Yılmaz",
      role: "customer",
      emailVerified: true,
      twoFactorEnabled: true,
      ...overrides.user,
    },
  };
}

/** Everything written to the console during the test, as one string. */
function loggedText(...spies: ReturnType<typeof vi.spyOn>[]): string {
  return spies.flatMap((spy) => spy.mock.calls.flat().map(String)).join("\n");
}

function parsedLines(spy: ReturnType<typeof vi.spyOn>): unknown[] {
  return spy.mock.calls.map((call: unknown[]) => JSON.parse(call.map(String).join(" ")));
}

let requestHeaders: Headers;
let consoleError: ReturnType<typeof vi.spyOn>;
let consoleWarn: ReturnType<typeof vi.spyOn>;
let consoleInfo: ReturnType<typeof vi.spyOn>;
let consoleLog: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  vi.resetAllMocks();
  vi.useFakeTimers();
  vi.setSystemTime(NOW);

  requestHeaders = new Headers({ cookie: COOKIE });
  headers.mockResolvedValue(requestHeaders);
  getAuth.mockResolvedValue({ api: { getSession: getSessionRecord, signOut } });
  redirect.mockImplementation((target: string) => {
    throw new RedirectCalled(target);
  });

  consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
  consoleWarn = vi.spyOn(console, "warn").mockImplementation(() => {});
  consoleInfo = vi.spyOn(console, "info").mockImplementation(() => {});
  consoleLog = vi.spyOn(console, "log").mockImplementation(() => {});
});

afterEach(() => {
  vi.useRealTimers();
  consoleError.mockRestore();
  consoleWarn.mockRestore();
  consoleInfo.mockRestore();
  consoleLog.mockRestore();
});

describe("getSession", () => {
  it("returns only userId, email, name and role for a valid two-step session", async () => {
    getSessionRecord.mockResolvedValue(sessionRecord());

    const user = await getSession();

    expect(user).toStrictEqual({ userId: USER_ID, email: EMAIL, name: "Ayşe Yılmaz", role: "customer" });
    expect(structuredClone(user)).toStrictEqual(user);
    expect(getSessionRecord).toHaveBeenCalledOnce();
    expect(getSessionRecord).toHaveBeenCalledWith({ headers: requestHeaders, method: "GET" });
    expect(signOut).not.toHaveBeenCalled();
    expect(consoleError).not.toHaveBeenCalled();
    expect(consoleWarn).not.toHaveBeenCalled();
  });

  it("judges the session against the current time", async () => {
    getSessionRecord.mockResolvedValue(sessionRecord({ session: { expiresAt: new Date(NOW + 1) } }));
    expect(await getSession()).not.toBeNull();

    vi.setSystemTime(NOW + 1);
    expect(await getSession()).toBeNull();
  });

  it("returns null when there is no session", async () => {
    getSessionRecord.mockResolvedValue(null);
    expect(await getSession()).toBeNull();
  });

  it("returns null and logs the error name only when auth cannot start", async () => {
    getAuth.mockRejectedValue(
      Object.assign(new Error("BETTER_AUTH_SECRET must be at least 32 characters"), { name: "AuthEnvError" }),
    );

    expect(await getSession()).toBeNull();

    expect(parsedLines(consoleError)).toStrictEqual([
      { event: "auth.session.read_failed", errorName: "AuthEnvError" },
    ]);
    expect(getSessionRecord).not.toHaveBeenCalled();
  });

  it("returns null and logs name and code only when reading the session throws", async () => {
    getSessionRecord.mockRejectedValue(
      Object.assign(
        new Error(`session lookup for ${EMAIL} with token ${TOKEN} failed on mongodb://app:s3cret@db.internal`),
        { name: "MongoServerError", code: 13 },
      ),
    );

    expect(await getSession()).toBeNull();

    expect(parsedLines(consoleError)).toStrictEqual([
      { event: "auth.session.read_failed", errorName: "MongoServerError", errorCode: 13 },
    ]);
    const logged = loggedText(consoleError, consoleWarn, consoleInfo, consoleLog);
    expect(logged).not.toContain(EMAIL);
    expect(logged).not.toContain(TOKEN);
    expect(logged).not.toContain("s3cret");
  });

  it("returns null when something that is not an Error is thrown", async () => {
    getSessionRecord.mockRejectedValue("boom");
    expect(await getSession()).toBeNull();
    expect(parsedLines(consoleError)).toStrictEqual([
      { event: "auth.session.read_failed", errorName: "UnknownError" },
    ]);
  });

  it.each([
    ["false", false],
    ["missing", undefined],
  ])(
    "returns null and logs a rejection when the second-step flag is %s",
    async (_label, flag) => {
      getSessionRecord.mockResolvedValue(sessionRecord({ session: { twoFactorVerified: flag } }));

      expect(await getSession()).toBeNull();

      expect(parsedLines(consoleWarn)).toStrictEqual([
        { event: "auth.session.rejected", reason: "second-factor-missing", userId: USER_ID },
      ]);
      const logged = loggedText(consoleError, consoleWarn, consoleInfo, consoleLog);
      expect(logged).not.toContain(EMAIL);
      expect(logged).not.toContain(TOKEN);
      expect(logged).not.toContain("auth.session_token");
      expect(logged).not.toContain("pendingvalue");
    },
  );

  it("returns null and logs an expired session", async () => {
    getSessionRecord.mockResolvedValue(sessionRecord({ session: { expiresAt: new Date(NOW) } }));

    expect(await getSession()).toBeNull();
    expect(parsedLines(consoleWarn)).toStrictEqual([
      { event: "auth.session.rejected", reason: "expired", userId: USER_ID },
    ]);
  });

  it("returns null and logs a malformed record without a user id", async () => {
    getSessionRecord.mockResolvedValue(sessionRecord({ user: { role: "superadmin" } }));

    expect(await getSession()).toBeNull();
    expect(parsedLines(consoleWarn)).toStrictEqual([
      { event: "auth.session.rejected", reason: "malformed" },
    ]);
  });

  it("does not swallow Next.js control errors thrown while reading", async () => {
    const actual = await vi.importActual<typeof import("next/navigation")>("next/navigation");
    let controlError: unknown;
    try {
      actual.redirect("/elsewhere");
    } catch (error) {
      controlError = error;
    }
    expect(controlError).toMatchObject({ digest: expect.stringMatching(/^NEXT_REDIRECT;/) });
    getSessionRecord.mockRejectedValue(controlError);

    await expect(getSession()).rejects.toBe(controlError);
    expect(consoleError).not.toHaveBeenCalled();
  });

  it("does not swallow a dynamic-rendering bailout from reading the headers", async () => {
    const bailout = Object.assign(new Error("Dynamic server usage: headers"), {
      digest: "DYNAMIC_SERVER_USAGE",
    });
    headers.mockRejectedValue(bailout);

    await expect(getSession()).rejects.toBe(bailout);
    expect(getAuth).not.toHaveBeenCalled();
    expect(consoleError).not.toHaveBeenCalled();
  });
});

/** The request headers of a Server Action call (Next.js sends the action id in `next-action`). */
function actionRequest(actionId = "7f3a9c0d1e2b4a5968776655443322110099aabb") {
  requestHeaders = new Headers({ cookie: COOKIE, "next-action": actionId });
  headers.mockResolvedValue(requestHeaders);
}

describe("getSession read method", () => {
  it("reads with POST when the request is a Server Action", async () => {
    actionRequest();
    getSessionRecord.mockResolvedValue(sessionRecord());

    expect(await getSession()).not.toBeNull();
    expect(getSessionRecord).toHaveBeenCalledOnce();
    expect(getSessionRecord).toHaveBeenCalledWith({ headers: requestHeaders, method: "POST" });
  });

  it("reads with GET when the next-action header is empty", async () => {
    actionRequest("");
    getSessionRecord.mockResolvedValue(sessionRecord());

    await getSession();
    expect(getSessionRecord).toHaveBeenCalledWith({ headers: requestHeaders, method: "GET" });
  });

  it("reads with GET when there is no next-action header", async () => {
    getSessionRecord.mockResolvedValue(null);

    expect(await getSession()).toBeNull();
    expect(getSessionRecord).toHaveBeenCalledWith({ headers: requestHeaders, method: "GET" });
  });

  it("does not sign out a valid session read from a Server Action", async () => {
    actionRequest();
    getSessionRecord.mockResolvedValue(sessionRecord());

    expect(await getSession()).not.toBeNull();
    expect(signOut).not.toHaveBeenCalled();
  });
});

describe("getSession revoking a refused session", () => {
  const LIMIT_EXCEEDED_CREATED_AT = new Date(NOW - 31 * DAY);

  const revokedReasons = [
    ["past the absolute limit", "absolute-limit", sessionRecord({ session: { createdAt: LIMIT_EXCEEDED_CREATED_AT } })],
    ["without the second step", "second-factor-missing", sessionRecord({ session: { twoFactorVerified: false } })],
  ] as const;

  const keptReasons = [
    ["malformed", "malformed", sessionRecord({ user: { role: "superadmin" } })],
    [
      "belonging to another user",
      "user-mismatch",
      sessionRecord({ session: { userId: "64b7f0c2a1d2e3f4a5b6c7d9" } }),
    ],
    ["dated in the future", "issued-in-future", sessionRecord({ session: { createdAt: new Date(NOW + DAY) } })],
    ["expired", "expired", sessionRecord({ session: { expiresAt: new Date(NOW - 1) } })],
  ] as const;

  it.each(revokedReasons)(
    "signs out a session %s once, with the request headers, in a Server Action",
    async (_label, reason, record) => {
      actionRequest();
      getSessionRecord.mockResolvedValue(record);
      signOut.mockResolvedValue({ success: true });

      expect(await getSession()).toBeNull();

      expect(signOut).toHaveBeenCalledOnce();
      expect(signOut).toHaveBeenCalledWith({ headers: requestHeaders });
      expect(parsedLines(consoleWarn)).toStrictEqual([
        { event: "auth.session.rejected", reason, userId: USER_ID },
      ]);
      expect(consoleError).not.toHaveBeenCalled();
    },
  );

  it.each(revokedReasons)(
    "does not sign out a session %s while a page renders (GET)",
    async (_label, reason, record) => {
      getSessionRecord.mockResolvedValue(record);

      expect(await getSession()).toBeNull();

      expect(signOut).not.toHaveBeenCalled();
      expect(parsedLines(consoleWarn)).toStrictEqual([
        { event: "auth.session.rejected", reason, userId: USER_ID },
      ]);
    },
  );

  it.each(keptReasons)("does not sign out a session that is %s, even in a Server Action", async (_label, reason, record) => {
    actionRequest();
    getSessionRecord.mockResolvedValue(record);

    expect(await getSession()).toBeNull();

    expect(signOut).not.toHaveBeenCalled();
    expect(parsedLines(consoleWarn)).toMatchObject([{ event: "auth.session.rejected", reason }]);
  });

  it("does not sign out when there is no session", async () => {
    actionRequest();
    getSessionRecord.mockResolvedValue(null);

    expect(await getSession()).toBeNull();
    expect(signOut).not.toHaveBeenCalled();
  });

  it.each(revokedReasons)(
    "returns null and logs only reason, error name and code when signing out a session %s fails",
    async (_label, reason, record) => {
      actionRequest();
      getSessionRecord.mockResolvedValue(record);
      signOut.mockRejectedValue(
        Object.assign(
          new Error(`delete session ${TOKEN} of ${EMAIL} failed on mongodb://app:s3cret@db.internal`),
          { name: "MongoServerError", code: 91 },
        ),
      );

      expect(await getSession()).toBeNull();

      expect(signOut).toHaveBeenCalledOnce();
      expect(parsedLines(consoleError)).toStrictEqual([
        { event: "auth.session.revoke_failed", reason, errorName: "MongoServerError", errorCode: 91 },
      ]);
      const logged = loggedText(consoleError, consoleWarn, consoleInfo, consoleLog);
      expect(logged).not.toContain(EMAIL);
      expect(logged).not.toContain(TOKEN);
      expect(logged).not.toContain("auth.session_token");
      expect(logged).not.toContain("pendingvalue");
      expect(logged).not.toContain("s3cret");
    },
  );

  it("does not let a failed sign-out turn a refused session into a user for requireUser", async () => {
    actionRequest();
    getSessionRecord.mockResolvedValue(sessionRecord({ session: { twoFactorVerified: false } }));
    signOut.mockRejectedValue(new Error("db down"));

    await expect(requireUser("/hesabim")).rejects.toBeInstanceOf(RedirectCalled);
    expect(redirect).toHaveBeenCalledOnce();
  });
});

describe("requireUser", () => {
  it("returns the user of a valid session without redirecting", async () => {
    getSessionRecord.mockResolvedValue(sessionRecord({ user: { role: "admin" } }));

    expect(await requireUser("/admin")).toStrictEqual({
      userId: USER_ID,
      email: EMAIL,
      name: "Ayşe Yılmaz",
      role: "admin",
    });
    expect(redirect).not.toHaveBeenCalled();
  });

  it("sends a visitor without a session to sign-in with the page to return to", async () => {
    getSessionRecord.mockResolvedValue(null);

    const thrown = await requireUser("/hesabim/siparisler?durum=acik").catch((error: unknown) => error);

    expect(thrown).toBeInstanceOf(RedirectCalled);
    expect(redirect).toHaveBeenCalledOnce();
    const target = new URL((thrown as RedirectCalled).target, "http://site.invalid");
    expect(target.origin).toBe("http://site.invalid");
    expect(target.pathname).toBe("/giris");
    expect(target.searchParams.get("returnTo")).toBe("/hesabim/siparisler?durum=acik");
  });

  it.each([
    ["no returnTo", undefined],
    ["a protocol-relative returnTo", "//evil.example"],
    ["an absolute returnTo", "https://evil.example/hesabim"],
    ["a backslash returnTo", "/\\evil.example"],
  ])("sends a visitor without a session to the bare sign-in page for %s", async (_label, returnTo) => {
    getSessionRecord.mockResolvedValue(null);

    await expect(requireUser(returnTo)).rejects.toBeInstanceOf(RedirectCalled);
    expect(redirect).toHaveBeenCalledWith("/giris");
  });

  it("redirects instead of returning a user when the session read fails", async () => {
    getSessionRecord.mockRejectedValue(new Error("db down"));

    await expect(requireUser("/hesabim")).rejects.toBeInstanceOf(RedirectCalled);
    expect(redirect).toHaveBeenCalledOnce();
  });

  it("redirects a password-only session that skipped the emailed code", async () => {
    getSessionRecord.mockResolvedValue(sessionRecord({ session: { twoFactorVerified: false } }));

    await expect(requireUser("/hesabim")).rejects.toBeInstanceOf(RedirectCalled);
    expect(redirect).toHaveBeenCalledOnce();
  });
});
