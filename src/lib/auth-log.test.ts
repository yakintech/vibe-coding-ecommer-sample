import { describe, expect, it } from "vitest";
import {
  authLibraryLogEntry,
  passwordVerifyFailedLogEntry,
  sessionReadFailedLogEntry,
  sessionRejectedLogEntry,
  sessionRevokeFailedLogEntry,
} from "./auth-log";

const USER_ID = "64b7f0c2a1d2e3f4a5b6c7d8";

function mongoError() {
  return Object.assign(
    new Error(
      'E11000 duplicate key error collection: ecommerce.users index: users_email_uidx dup key: { email: "ayse@example.com" } on mongodb://app:s3cret@db.internal',
    ),
    { name: "MongoServerError", code: 11000 },
  );
}

describe("error summaries", () => {
  it.each([
    ["sessionReadFailedLogEntry", sessionReadFailedLogEntry, "auth.session.read_failed"],
    ["passwordVerifyFailedLogEntry", passwordVerifyFailedLogEntry, "auth.password.verify_failed"],
  ] as const)("%s keeps only the error's name and code", (_label, build, event) => {
    const entry = build(mongoError());
    expect(entry).toStrictEqual({ event, errorName: "MongoServerError", errorCode: 11000 });
    const line = JSON.stringify(entry);
    expect(line).not.toContain("ayse@example.com");
    expect(line).not.toContain("s3cret");
    expect(line).not.toContain("duplicate key");
  });

  it.each([
    ["sessionReadFailedLogEntry", sessionReadFailedLogEntry, "auth.session.read_failed"],
    ["passwordVerifyFailedLogEntry", passwordVerifyFailedLogEntry, "auth.password.verify_failed"],
  ] as const)("%s keeps a string code", (_label, build, event) => {
    const error = Object.assign(new Error("connect ECONNREFUSED"), { code: "ECONNREFUSED" });
    expect(build(error)).toStrictEqual({ event, errorName: "Error", errorCode: "ECONNREFUSED" });
  });

  it.each([
    ["a thrown string", "token abc for ayse@example.com"],
    ["a thrown plain object", { message: "ayse@example.com", password: "Parola123!" }],
    ["undefined", undefined],
    ["null", null],
  ])("names %s UnknownError and keeps nothing else", (_label, thrown) => {
    expect(sessionReadFailedLogEntry(thrown)).toStrictEqual({
      event: "auth.session.read_failed",
      errorName: "UnknownError",
    });
  });

  it("drops a code that is not a string or a number", () => {
    const error = Object.assign(new Error("x"), { name: "WeirdError", code: { email: "ayse@example.com" } });
    expect(sessionReadFailedLogEntry(error)).toStrictEqual({
      event: "auth.session.read_failed",
      errorName: "WeirdError",
    });
  });
});

describe("sessionRejectedLogEntry", () => {
  it("carries the user id when it is known", () => {
    expect(sessionRejectedLogEntry("expired", USER_ID)).toStrictEqual({
      event: "auth.session.rejected",
      reason: "expired",
      userId: USER_ID,
    });
  });

  it("leaves the user id out when it is not known", () => {
    const entry = sessionRejectedLogEntry("malformed");
    expect(entry).toStrictEqual({ event: "auth.session.rejected", reason: "malformed" });
    expect("userId" in entry).toBe(false);
  });
});

describe("sessionRevokeFailedLogEntry", () => {
  it.each(["absolute-limit", "second-factor-missing"] as const)(
    "keeps only the event, the reason (%s) and the error's name and code",
    (reason) => {
      const entry = sessionRevokeFailedLogEntry(reason, mongoError());
      expect(entry).toStrictEqual({
        event: "auth.session.revoke_failed",
        reason,
        errorName: "MongoServerError",
        errorCode: 11000,
      });
      const line = JSON.stringify(entry);
      expect(line).not.toContain("ayse@example.com");
      expect(line).not.toContain("s3cret");
      expect(line).not.toContain("duplicate key");
    },
  );

  it("names a thrown non-error UnknownError and keeps nothing from it", () => {
    const entry = sessionRevokeFailedLogEntry("second-factor-missing", {
      message: "token abc for ayse@example.com",
      code: { cookie: "auth.session_token=abc" },
    });
    expect(entry).toStrictEqual({
      event: "auth.session.revoke_failed",
      reason: "second-factor-missing",
      errorName: "UnknownError",
    });
  });
});

describe("authLibraryLogEntry", () => {
  it("keeps the level and the library's message", () => {
    expect(authLibraryLogEntry("warn", "Rate limit exceeded", [])).toStrictEqual({
      event: "auth.library",
      level: "warn",
      message: "Rate limit exceeded",
    });
  });

  it.each([
    ["a plain address", "User ayse.yilmaz@example.com not found", "ayse.yilmaz"],
    ["an address in angle brackets", "Sending to <mehmet@example.com>", "mehmet"],
    ["an address followed by a comma", "Failed for zeynep@example.com, retrying", "zeynep"],
    ["an address with Turkish characters", "Kullanıcı çağla.öztürk@örnek.com.tr bulunamadı", "çağla"],
    ["an address in upper case", "USER AYSE@EXAMPLE.COM", "AYSE"],
    ["an address inside quotes", 'email "ilker@example.com" taken', "ilker"],
  ])("masks %s", (_label, message, localPart) => {
    const entry = authLibraryLogEntry("error", message, []);
    const line = JSON.stringify(entry);
    expect(line).not.toContain("@");
    expect(line).not.toContain(localPart);
    expect(entry).toMatchObject({ message: expect.stringContaining("[email]") });
  });

  it("keeps the words around a masked address", () => {
    expect(authLibraryLogEntry("error", "User ayse@example.com not found", [])).toMatchObject({
      message: "User [email] not found",
    });
  });

  it("masks before shortening, so a cut never leaves part of an address", () => {
    for (let padding = 0; padding <= 1200; padding += 1) {
      const message = `${"x".repeat(padding)} qzqzlocal@example.com tail`;
      const line = JSON.stringify(authLibraryLogEntry("error", message, []));
      expect(line, `padding ${padding}`).not.toContain("qz");
      expect(line, `padding ${padding}`).not.toContain("@");
    }
  });

  it("limits the message length", () => {
    const entry = authLibraryLogEntry("error", "y".repeat(100_000), []);
    if (entry.event !== "auth.library") throw new Error("unexpected event");
    expect(entry.message.length).toBeGreaterThan(0);
    expect(entry.message.length).toBeLessThan(1000);
  });

  it.each([
    ["a number", 42],
    ["an object", { email: "ayse@example.com" }],
    ["undefined", undefined],
  ])("writes an empty message when the message is %s", (_label, message) => {
    expect(authLibraryLogEntry("info", message, [])).toStrictEqual({
      event: "auth.library",
      level: "info",
      message: "",
    });
  });

  it("keeps only errors from the extra arguments, each as name and code", () => {
    const entry = authLibraryLogEntry("error", "Failed to create user", [
      { email: "ayse@example.com", password: "Parola123!" },
      "ayse@example.com",
      mongoError(),
      new TypeError("Cannot read properties of undefined (reading 'token')"),
      123,
    ]);
    expect(entry).toStrictEqual({
      event: "auth.library",
      level: "error",
      message: "Failed to create user",
      errors: [
        { errorName: "MongoServerError", errorCode: 11000 },
        { errorName: "TypeError" },
      ],
    });
    const line = JSON.stringify(entry);
    expect(line).not.toContain("Parola123!");
    expect(line).not.toContain("ayse@example.com");
    expect(line).not.toContain("duplicate key");
    expect(line).not.toContain("reading 'token'");
  });

  it("has no errors field when no argument is an error", () => {
    const entry = authLibraryLogEntry("warn", "note", [{ a: 1 }, "b"]);
    expect("errors" in entry).toBe(false);
  });
});
