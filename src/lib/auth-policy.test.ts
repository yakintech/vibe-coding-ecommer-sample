import { describe, expect, it } from "vitest";
import {
  CREDENTIAL_PROVIDER_ID,
  NO_BACKUP_CODES,
  SECOND_FACTOR_MODEL,
  SECOND_FACTOR_PATH,
  needsSecondFactorRecord,
  newUserFields,
  secondFactorRecordFields,
  sessionCreationFields,
} from "./auth-policy";

describe("newUserFields", () => {
  it("gives every new account the customer role and the emailed-code step", () => {
    expect(newUserFields()).toStrictEqual({ role: "customer", twoFactorEnabled: true });
  });

  it("overrides a role and a disabled second step sent with sign-up when merged over the request", () => {
    const fromClient = { email: "a@example.com", name: "Ali", role: "admin", twoFactorEnabled: false };
    expect({ ...fromClient, ...newUserFields() }).toStrictEqual({
      email: "a@example.com",
      name: "Ali",
      role: "customer",
      twoFactorEnabled: true,
    });
  });
});

describe("sessionCreationFields", () => {
  it("marks a session opened by the emailed-code endpoint as having passed the second step", () => {
    expect(SECOND_FACTOR_PATH).toBe("/two-factor/verify-otp");
    expect(sessionCreationFields("/two-factor/verify-otp")).toStrictEqual({ twoFactorVerified: true });
  });

  it.each([
    ["password sign-in", "/sign-in/email"],
    ["sign-up", "/sign-up/email"],
    ["the authenticator-app endpoint", "/two-factor/verify-totp"],
    ["the backup-code endpoint", "/two-factor/verify-backup-code"],
    ["the code endpoint with a trailing slash", "/two-factor/verify-otp/"],
    ["the code endpoint in upper case", "/TWO-FACTOR/VERIFY-OTP"],
    ["the code endpoint with a query", "/two-factor/verify-otp?x=1"],
    ["an empty path", ""],
    ["undefined", undefined],
    ["null", null],
    ["a number", 1],
    ["an object that prints as the code endpoint", { toString: () => "/two-factor/verify-otp" }],
  ])("does not mark a session opened by %s", (_label, path) => {
    expect(sessionCreationFields(path)).toStrictEqual({ twoFactorVerified: false });
  });
});

describe("needsSecondFactorRecord", () => {
  it("asks for the second-step record for an email + password account", () => {
    expect(CREDENTIAL_PROVIDER_ID).toBe("credential");
    expect(needsSecondFactorRecord("credential")).toBe(true);
  });

  it.each([
    ["a social provider", "google"],
    ["another provider", "github"],
    ["the provider in upper case", "Credential"],
    ["the provider with spaces", " credential "],
    ["an empty provider", ""],
    ["undefined", undefined],
    ["null", null],
    ["an operator object", { $ne: null }],
    ["an object that prints as credential", { toString: (): string => "credential" }],
  ])("does not ask for it for %s", (_label, providerId) => {
    expect(needsSecondFactorRecord(providerId)).toBe(false);
  });
});

describe("secondFactorRecordFields", () => {
  it("writes the user, the sealed secret and codes, and an authenticator never set up", () => {
    const fields = secondFactorRecordFields({
      userId: "64b7f0c2a1d2e3f4a5b6c7d8",
      sealedSecret: "sealed-secret",
      sealedBackupCodes: "sealed-codes",
    });
    expect(fields).toStrictEqual({
      userId: "64b7f0c2a1d2e3f4a5b6c7d8",
      secret: "sealed-secret",
      backupCodes: "sealed-codes",
      verified: false,
    });
    expect(structuredClone(fields)).toStrictEqual(fields);
  });

  it("does not carry extra fields given with the input", () => {
    const input = {
      userId: "64b7f0c2a1d2e3f4a5b6c7d8",
      sealedSecret: "s",
      sealedBackupCodes: "c",
      verified: true,
      role: "admin",
    };
    expect(secondFactorRecordFields(input)).toStrictEqual({
      userId: "64b7f0c2a1d2e3f4a5b6c7d8",
      secret: "s",
      backupCodes: "c",
      verified: false,
    });
  });

  it("names the two-step plugin's table and stores an empty backup code list", () => {
    expect(SECOND_FACTOR_MODEL).toBe("twoFactor");
    expect(JSON.parse(NO_BACKUP_CODES)).toStrictEqual([]);
  });
});
