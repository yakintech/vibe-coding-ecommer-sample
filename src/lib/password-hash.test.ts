import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ARGON2ID_OPTIONS, hashPassword, verifyPassword } from "./password-hash";

const PASSWORD = "Doğru-Parola-ışık-Çğü 2026";

let consoleError: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  consoleError.mockRestore();
});

describe("hashPassword", () => {
  it("uses Argon2id with m=19456, t=2, p=1", () => {
    expect(ARGON2ID_OPTIONS).toMatchObject({ memoryCost: 19456, timeCost: 2, parallelism: 1 });
  });

  it("writes an Argon2id hash string carrying those parameters", async () => {
    const stored = await hashPassword(PASSWORD);
    expect(stored).toMatch(/^\$argon2id\$v=19\$m=19456,t=2,p=1\$[A-Za-z0-9+/]+\$[A-Za-z0-9+/]+$/);
    expect(stored).not.toContain(PASSWORD);
  });

  it("salts every hash, so the same password hashes differently", async () => {
    const [first, second] = await Promise.all([hashPassword(PASSWORD), hashPassword(PASSWORD)]);
    expect(first).not.toBe(second);
  });
});

describe("verifyPassword", () => {
  it("accepts the password the hash was made from", async () => {
    const stored = await hashPassword(PASSWORD);
    expect(await verifyPassword({ hash: stored, password: PASSWORD })).toBe(true);
  });

  it.each([
    ["a different password", "Yanlis-Parola-123"],
    ["the same password in other case", PASSWORD.toLocaleUpperCase("tr")],
    ["the password with a trailing space", `${PASSWORD} `],
    ["the password with dotless i swapped for i", PASSWORD.replace("ı", "i")],
    ["an empty password", ""],
  ])("refuses %s", async (_label, attempt) => {
    const stored = await hashPassword(PASSWORD);
    expect(await verifyPassword({ hash: stored, password: attempt })).toBe(false);
  });

  it.each([
    ["an empty string", ""],
    ["plain text", "not-a-hash"],
    ["the password itself", PASSWORD],
    ["a truncated Argon2id hash", "$argon2id$v=19$m=19456,t=2,p=1$broken"],
    ["a bcrypt hash", "$2b$10$abcdefghijklmnopqrstuuJ3m5bGkPZ6Q2JxW1lUoV8xY9zA0bC1d"],
  ])("returns false for %s as the stored hash instead of throwing", async (_label, stored) => {
    await expect(verifyPassword({ hash: stored, password: PASSWORD })).resolves.toBe(false);
  });

  it("logs a broken stored hash by event and error name only, never the password or the hash", async () => {
    const stored = "$argon2id$v=19$m=19456,t=2,p=1$broken";
    await verifyPassword({ hash: stored, password: PASSWORD });

    expect(consoleError).toHaveBeenCalledOnce();
    const line = consoleError.mock.calls[0].map(String).join(" ");
    const entry = JSON.parse(line) as Record<string, unknown>;
    expect(entry.event).toBe("auth.password.verify_failed");
    expect(typeof entry.errorName).toBe("string");
    expect(Object.keys(entry).every((key) => ["event", "errorName", "errorCode"].includes(key))).toBe(true);
    expect(line).not.toContain(PASSWORD);
    expect(line).not.toContain("broken");
  });

  it("does not log a wrong password", async () => {
    const stored = await hashPassword(PASSWORD);
    await verifyPassword({ hash: stored, password: "Yanlis-Parola-123" });
    expect(consoleError).not.toHaveBeenCalled();
  });
});
