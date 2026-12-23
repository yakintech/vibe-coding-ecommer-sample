import { describe, expect, it } from "vitest";
import {
  SERVER_ACTION_HEADER,
  SESSION_ABSOLUTE_SECONDS,
  SESSION_IDLE_SECONDS,
  decideSession,
  sessionReadMethod,
  shouldRevokeRejectedSession,
  type SessionRejection,
} from "./session-policy";

const NOW = Date.UTC(2026, 11, 23, 12, 0, 0);
const MINUTE = 60 * 1000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

const USER_ID = "64b7f0c2a1d2e3f4a5b6c7d8";
const OTHER_USER_ID = "64b7f0c2a1d2e3f4a5b6c7d9";

type RecordOverrides = {
  session?: Record<string, unknown>;
  user?: Record<string, unknown>;
};

/** A session record shaped like the one the auth library reads from the database. */
function record(overrides: RecordOverrides = {}) {
  return {
    session: {
      id: "65a000000000000000000001",
      token: "session-token-secret-value",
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
      email: "ayse.yilmaz@example.com",
      name: "Ayşe Yılmaz",
      role: "customer",
      emailVerified: true,
      twoFactorEnabled: true,
      image: null,
      createdAt: new Date(NOW - 90 * DAY),
      updatedAt: new Date(NOW - 90 * DAY),
      ...overrides.user,
    },
  };
}

function withoutKey(source: Record<string, unknown>, key: string) {
  const copy = { ...source };
  delete copy[key];
  return copy;
}

describe("session limits", () => {
  it("keeps an idle session for 7 days, a customer session for at most 30 days and an admin session for at most 12 hours", () => {
    expect(SESSION_IDLE_SECONDS).toBe(7 * 24 * 60 * 60);
    expect(SESSION_ABSOLUTE_SECONDS).toStrictEqual({
      customer: 30 * 24 * 60 * 60,
      admin: 12 * 60 * 60,
    });
  });
});

describe("decideSession", () => {
  it.each([
    ["null", null],
    ["undefined", undefined],
  ])("treats a missing record (%s) as signed out", (_label, value) => {
    expect(decideSession(value, NOW)).toStrictEqual({ status: "signed-out" });
  });

  it("returns only userId, email, name and role for a valid two-step session", () => {
    const decision = decideSession(record(), NOW);

    expect(decision).toStrictEqual({
      status: "signed-in",
      user: {
        userId: USER_ID,
        email: "ayse.yilmaz@example.com",
        name: "Ayşe Yılmaz",
        role: "customer",
      },
    });
    expect(structuredClone(decision)).toStrictEqual(decision);
  });

  it("signs in an admin within the admin limit", () => {
    const decision = decideSession(record({ user: { role: "admin" } }), NOW);
    expect(decision).toStrictEqual({
      status: "signed-in",
      user: {
        userId: USER_ID,
        email: "ayse.yilmaz@example.com",
        name: "Ayşe Yılmaz",
        role: "admin",
      },
    });
  });

  describe("malformed records", () => {
    const base = record();
    it.each([
      ["a record that is a string", "session-token"],
      ["a record that is an empty object", {}],
      ["a record without a session", { user: base.user }],
      ["a record without a user", { session: base.session }],
      ["an unknown role", record({ user: { role: "superadmin" } })],
      ["a role in other case", record({ user: { role: "Admin" } })],
      ["a missing role", { session: base.session, user: withoutKey(base.user, "role") }],
      ["a user id that is too short", record({ user: { id: "64b7f0c2" } })],
      ["a user id with non-hex characters", record({ user: { id: "64b7f0c2a1d2e3f4a5b6c7zz" } })],
      ["a user id that is an operator object", record({ user: { id: { $ne: null } } })],
      ["a session user id that is not an object id", record({ session: { userId: "not-an-id" } })],
      ["a missing session user id", { session: withoutKey(base.session, "userId"), user: base.user }],
      ["a missing createdAt", { session: withoutKey(base.session, "createdAt"), user: base.user }],
      ["a missing expiresAt", { session: withoutKey(base.session, "expiresAt"), user: base.user }],
      ["an expiresAt that is a string", record({ session: { expiresAt: new Date(NOW + DAY).toISOString() } })],
      ["a missing email", { session: base.session, user: withoutKey(base.user, "email") }],
      ["an empty email", record({ user: { email: "" } })],
      ["a missing name", { session: base.session, user: withoutKey(base.user, "name") }],
    ])("rejects %s as malformed, without a user id", (_label, value) => {
      const decision = decideSession(value, NOW);
      expect(decision).toStrictEqual({ status: "rejected", reason: "malformed" });
      expect("userId" in decision).toBe(false);
    });
  });

  it("rejects a session that belongs to another user", () => {
    expect(decideSession(record({ session: { userId: OTHER_USER_ID } }), NOW)).toStrictEqual({
      status: "rejected",
      reason: "user-mismatch",
      userId: USER_ID,
    });
  });

  describe("expiry", () => {
    it.each([
      ["one millisecond before expiry", NOW + 1, "signed-in"],
      ["exactly at expiry", NOW, "rejected"],
      ["one millisecond after expiry", NOW - 1, "rejected"],
    ])("%s -> %s", (_label, expiresAtMs, status) => {
      const decision = decideSession(record({ session: { expiresAt: new Date(expiresAtMs) } }), NOW);
      expect(decision.status).toBe(status);
      if (status === "rejected") {
        expect(decision).toStrictEqual({ status: "rejected", reason: "expired", userId: USER_ID });
      }
    });
  });

  describe("sessions dated in the future", () => {
    it("accepts a createdAt one minute ahead of the clock (server drift)", () => {
      const decision = decideSession(record({ session: { createdAt: new Date(NOW + MINUTE) } }), NOW);
      expect(decision.status).toBe("signed-in");
    });

    it.each([
      ["ten minutes", 10 * MINUTE],
      ["one hour", HOUR],
      ["one day", DAY],
    ])("rejects a createdAt %s ahead of the clock", (_label, aheadMs) => {
      const decision = decideSession(
        record({ session: { createdAt: new Date(NOW + aheadMs), expiresAt: new Date(NOW + 7 * DAY) } }),
        NOW,
      );
      expect(decision).toStrictEqual({
        status: "rejected",
        reason: "issued-in-future",
        userId: USER_ID,
      });
    });
  });

  describe("absolute limit", () => {
    it.each([
      ["customer", "one millisecond before the limit", -1, "signed-in"],
      ["customer", "exactly at the limit", 0, "rejected"],
      ["customer", "one millisecond after the limit", 1, "rejected"],
      ["admin", "one millisecond before the limit", -1, "signed-in"],
      ["admin", "exactly at the limit", 0, "rejected"],
      ["admin", "one millisecond after the limit", 1, "rejected"],
    ] as const)("%s session %s -> %s", (role, _label, offsetMs, status) => {
      const limitMs = SESSION_ABSOLUTE_SECONDS[role] * 1000;
      const decision = decideSession(
        record({
          // Still within the idle limit: only the absolute limit can end it.
          session: { createdAt: new Date(NOW - limitMs - offsetMs), expiresAt: new Date(NOW + DAY) },
          user: { role },
        }),
        NOW,
      );
      expect(decision.status).toBe(status);
      if (status === "rejected") {
        expect(decision).toStrictEqual({
          status: "rejected",
          reason: "absolute-limit",
          userId: USER_ID,
        });
      }
    });

    it("ends a 13 hour old session for an admin but not for a customer", () => {
      const session = { createdAt: new Date(NOW - 13 * HOUR), expiresAt: new Date(NOW + DAY) };
      expect(decideSession(record({ session, user: { role: "customer" } }), NOW).status).toBe("signed-in");
      expect(decideSession(record({ session, user: { role: "admin" } }), NOW)).toStrictEqual({
        status: "rejected",
        reason: "absolute-limit",
        userId: USER_ID,
      });
    });
  });

  describe("second step", () => {
    it("rejects a session whose second-step flag is false", () => {
      expect(decideSession(record({ session: { twoFactorVerified: false } }), NOW)).toStrictEqual({
        status: "rejected",
        reason: "second-factor-missing",
        userId: USER_ID,
      });
    });

    it("rejects a session without the second-step flag", () => {
      const base = record();
      const value = { session: withoutKey(base.session, "twoFactorVerified"), user: base.user };
      expect(decideSession(value, NOW)).toStrictEqual({
        status: "rejected",
        reason: "second-factor-missing",
        userId: USER_ID,
      });
    });

    it.each([
      ["the string 'true'", "true"],
      ["the number 1", 1],
      ["null", null],
      ["an object", { verified: true }],
    ])("does not sign in a session whose flag is %s", (_label, flag) => {
      const decision = decideSession(record({ session: { twoFactorVerified: flag } }), NOW);
      expect(decision.status).toBe("rejected");
    });
  });
});

describe("sessionReadMethod", () => {
  it("names the header Next.js sends with a Server Action", () => {
    expect(SERVER_ACTION_HEADER).toBe("next-action");
  });

  it.each([
    ["a Server Action id", new Headers({ "next-action": "7f3a9c0d1e2b4a5968776655443322110099aabb" }), "POST"],
    ["the header in another case", new Headers({ "Next-Action": "7f3a9c0d1e2b" }), "POST"],
    ["an empty next-action header", new Headers({ "next-action": "" }), "GET"],
    ["no next-action header", new Headers({ cookie: "a=b" }), "GET"],
    ["no headers at all", new Headers(), "GET"],
    ["only a similar header", new Headers({ "x-next-action": "abc", action: "abc" }), "GET"],
  ] as const)("reads with %s -> %s", (_label, requestHeaders, method) => {
    expect(sessionReadMethod(requestHeaders)).toBe(method);
  });

  it("reads only the next-action header", () => {
    const get = (name: string) => (name === "next-action" ? "abc" : null);
    expect(sessionReadMethod({ get })).toBe("POST");
    expect(sessionReadMethod({ get: () => null })).toBe("GET");
  });
});

describe("shouldRevokeRejectedSession", () => {
  it.each([
    ["absolute-limit", true],
    ["second-factor-missing", true],
    ["malformed", false],
    ["user-mismatch", false],
    ["issued-in-future", false],
    ["expired", false],
  ] as [SessionRejection, boolean][])("%s -> revoke: %s", (reason, revoke) => {
    expect(shouldRevokeRejectedSession(reason)).toBe(revoke);
  });
});
