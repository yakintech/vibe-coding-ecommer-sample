import { getCookies } from "better-auth/cookies";
import { symmetricDecrypt } from "better-auth/crypto";
import type { BetterAuthOptions } from "better-auth/minimal";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { betterAuth, mongodbAdapter, nextCookies, twoFactor, connectDB, getCurrentAdapter } = vi.hoisted(() => ({
  getCurrentAdapter: vi.fn(),
  betterAuth: vi.fn(),
  mongodbAdapter: vi.fn(),
  nextCookies: vi.fn(),
  twoFactor: vi.fn(),
  connectDB: vi.fn(),
}));

vi.mock("better-auth", () => ({ getCurrentAdapter }));
vi.mock("better-auth/minimal", () => ({ betterAuth }));
vi.mock("better-auth/adapters/mongodb", () => ({ mongodbAdapter }));
vi.mock("better-auth/next-js", () => ({ nextCookies }));
vi.mock("better-auth/plugins/two-factor", () => ({ twoFactor }));
vi.mock("@/lib/db/connect", () => ({ connectDB }));

import { sessionCookieName } from "@/lib/auth-cookies";
import { SESSION_IDLE_SECONDS } from "@/lib/session-policy";

const SECRET = "Gizli-anahtar-0123456789abcdefghijklmnopqrstuvwxyz";

type Hook = (data: Record<string, unknown>, context?: unknown) => Promise<unknown>;
type TwoFactorOptions = {
  accountLockout?: unknown;
  totpOptions?: unknown;
  otpOptions: { sendOTP: (input: { user: { email: string }; otp: string }) => Promise<void> };
};

/**
 * Loads `auth.ts` afresh (its instance is cached per module). Modules compared
 * by identity are imported from the same fresh module graph.
 */
async function loadModules() {
  vi.resetModules();
  return {
    auth: await import("./auth"),
    authEmail: await import("@/lib/auth-email"),
    authEnv: await import("@/lib/auth-env"),
    passwordHash: await import("@/lib/password-hash"),
  };
}

/** Creates the auth instance and returns the options passed to Better Auth. */
async function loadOptions(): Promise<BetterAuthOptions> {
  const { auth } = await loadModules();
  await auth.getAuth();
  expect(betterAuth).toHaveBeenCalledOnce();
  return betterAuth.mock.calls[0][0] as BetterAuthOptions;
}

function userCreateHook(options: BetterAuthOptions): Hook {
  return options.databaseHooks?.user?.create?.before as unknown as Hook;
}

function accountCreateHook(options: BetterAuthOptions): Hook {
  return options.databaseHooks?.account?.create?.before as unknown as Hook;
}

function sessionCreateHook(options: BetterAuthOptions): Hook {
  return options.databaseHooks?.session?.create?.before as unknown as Hook;
}

/** What Better Auth writes: the incoming data with the hook's `data` merged over it. */
async function writtenWith(hook: Hook, data: Record<string, unknown>, context?: unknown) {
  const result = (await hook(data, context)) as { data?: Record<string, unknown> } | undefined;
  return { ...data, ...result?.data };
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv("BETTER_AUTH_SECRET", SECRET);
  vi.stubEnv("NEXT_PUBLIC_SITE_URL", "https://magaza.example.com");
  vi.stubEnv("NODE_ENV", "production");
  betterAuth.mockImplementation((options: unknown) => ({ options, api: {} }));
  mongodbAdapter.mockReturnValue("mongodb-adapter");
  nextCookies.mockReturnValue({ id: "next-cookies" });
  twoFactor.mockImplementation((options: unknown) => ({ id: "two-factor", options }));
  connectDB.mockResolvedValue({ connection: { db: { databaseName: "ecommerce" }, getClient: () => ({}) } });
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("new users", () => {
  it.each([
    ["a sign-up without a role", { email: "ali@example.com", name: "Ali" }],
    ["a sign-up asking for admin", { email: "ali@example.com", name: "Ali", role: "admin" }],
    [
      "a sign-up turning the second step off",
      { email: "ali@example.com", name: "Ali", role: "admin", twoFactorEnabled: false },
    ],
  ])("writes the customer role and the second step on for %s", async (_label, data) => {
    const written = await writtenWith(userCreateHook(await loadOptions()), data);
    expect(written).toMatchObject({ email: "ali@example.com", name: "Ali", role: "customer", twoFactorEnabled: true });
  });

  it.each([
    ["no image was sent", { email: "ali@example.com", name: "Ali" }],
    ["the image is undefined", { email: "ali@example.com", name: "Ali", image: undefined }],
    ["the image is null", { email: "ali@example.com", name: "Ali", image: null }],
  ])("writes image null when %s", async (_label, data) => {
    const written = await writtenWith(userCreateHook(await loadOptions()), data);
    expect(written).toHaveProperty("image", null);
    expect(written).toMatchObject({ role: "customer", twoFactorEnabled: true });
  });

  it("keeps the image sent with sign-up", async () => {
    const data = { email: "ali@example.com", name: "Ali", image: "https://cdn.example.com/ali.png" };
    const written = await writtenWith(userCreateHook(await loadOptions()), data);
    expect(written).toStrictEqual({ ...data, role: "customer", twoFactorEnabled: true });
  });

  it("does not take a role from sign-up input", async () => {
    const options = await loadOptions();
    expect(options.user?.additionalFields?.role).toMatchObject({ input: false, defaultValue: "customer" });
  });
});

describe("sign-up with a taken address", () => {
  type SyntheticUserParams = {
    coreFields: Record<string, unknown>;
    additionalFields: Record<string, unknown>;
    id: string;
  };
  type SyntheticUserFactory = (params: SyntheticUserParams) => Record<string, unknown>;

  const LIBRARY_ID = "Ab3dEf6hIj9kLm2nOp5qRs8tUv1wXy4z";
  const now = new Date("2026-12-23T10:00:00.000Z");
  const coreFields = {
    name: "Işıl Güneş",
    email: "isil@example.com",
    emailVerified: false,
    image: null,
    createdAt: now,
    updatedAt: now,
  };

  async function syntheticUserFactory(): Promise<SyntheticUserFactory> {
    const options = await loadOptions();
    const factory = options.emailAndPassword?.customSyntheticUser;
    expect(factory).toBeTypeOf("function");
    return factory as unknown as SyntheticUserFactory;
  }

  it("keeps sign-up from opening a session so a taken address gets the made-up answer", async () => {
    const options = await loadOptions();
    expect(options.emailAndPassword?.autoSignIn).toBe(false);
  });

  it("answers with an ObjectId-shaped id instead of the library's 32-character id", async () => {
    const make = await syntheticUserFactory();
    expect(LIBRARY_ID).toHaveLength(32);

    const user = make({ coreFields, additionalFields: { role: "customer" }, id: LIBRARY_ID });

    expect(user.id).toBeTypeOf("string");
    expect(user.id).toMatch(/^[0-9a-f]{24}$/);
    expect(user.id).not.toBe(LIBRARY_ID);
  });

  it("gives every made-up user a different id", async () => {
    const make = await syntheticUserFactory();
    const ids = new Set(
      Array.from({ length: 5 }, () => make({ coreFields, additionalFields: {}, id: LIBRARY_ID }).id),
    );
    expect(ids.size).toBe(5);
  });

  it("carries the core fields, the customer role and the second step on, like a new user", async () => {
    const make = await syntheticUserFactory();
    const user = make({ coreFields, additionalFields: { role: "customer" }, id: LIBRARY_ID });
    expect(user).toStrictEqual({
      ...coreFields,
      role: "customer",
      twoFactorEnabled: true,
      id: expect.stringMatching(/^[0-9a-f]{24}$/),
    });
  });

  it.each([
    ["an admin role", { role: "admin" }],
    ["the second step off", { twoFactorEnabled: false }],
    ["an admin role and the second step off", { role: "admin", twoFactorEnabled: false }],
  ])("still answers customer and second step on when the input carries %s", async (_label, additionalFields) => {
    const make = await syntheticUserFactory();
    const user = make({ coreFields, additionalFields, id: LIBRARY_ID });
    expect(user).toMatchObject({ ...coreFields, role: "customer", twoFactorEnabled: true });
  });

  it("matches the shape of a real new user written without an image", async () => {
    const options = await loadOptions();
    const make = options.emailAndPassword?.customSyntheticUser as unknown as SyntheticUserFactory;
    const signUp = { name: coreFields.name, email: coreFields.email, emailVerified: false, createdAt: now, updatedAt: now };

    const real = { ...(await writtenWith(userCreateHook(options), signUp)), id: "64b7f0c2a1d2e3f4a5b6c7d8" };
    const synthetic = make({ coreFields, additionalFields: { role: "customer" }, id: LIBRARY_ID });

    expect(Object.keys(synthetic).sort()).toStrictEqual(Object.keys(real).sort());
    expect({ ...synthetic, id: real.id }).toStrictEqual(real);
  });
});

describe("new sessions", () => {
  it("marks only a session opened by the emailed-code step", async () => {
    const hook = sessionCreateHook(await loadOptions());
    const session = { userId: "64b7f0c2a1d2e3f4a5b6c7d8", twoFactorVerified: true };

    expect(await writtenWith(hook, session, { path: "/two-factor/verify-otp" })).toMatchObject({
      twoFactorVerified: true,
    });
    expect(await writtenWith(hook, session, { path: "/sign-in/email" })).toMatchObject({
      twoFactorVerified: false,
    });
    expect(await writtenWith(hook, session, { path: "/sign-up/email" })).toMatchObject({
      twoFactorVerified: false,
    });
    expect(await writtenWith(hook, session, undefined)).toMatchObject({ twoFactorVerified: false });
    expect(await writtenWith(hook, session, null)).toMatchObject({ twoFactorVerified: false });
  });

  it("defaults the second-step flag to false and does not take it from input", async () => {
    const options = await loadOptions();
    expect(options.session?.additionalFields?.twoFactorVerified).toMatchObject({
      defaultValue: false,
      input: false,
    });
  });

  it("expires a session left unused for 7 days", async () => {
    const options = await loadOptions();
    expect(options.session?.expiresIn).toBe(SESSION_IDLE_SECONDS);
  });
});

describe("passwords", () => {
  it("hashes and verifies passwords with the Argon2id helpers", async () => {
    const { auth, passwordHash } = await loadModules();
    await auth.getAuth();
    const options = betterAuth.mock.calls[0][0] as BetterAuthOptions;
    expect(options.emailAndPassword?.enabled).toBe(true);
    expect(options.emailAndPassword?.password?.hash).toBe(passwordHash.hashPassword);
    expect(options.emailAndPassword?.password?.verify).toBe(passwordHash.verifyPassword);
  });
});

describe("one-time codes", () => {
  it("refuses to send a code while the email service does not exist", async () => {
    const { auth, authEmail } = await loadModules();
    await auth.getAuth();
    expect(twoFactor).toHaveBeenCalledOnce();
    const { otpOptions } = twoFactor.mock.calls[0][0] as TwoFactorOptions;

    await expect(
      otpOptions.sendOTP({ user: { email: "ali@example.com" }, otp: "482913" }),
    ).rejects.toBeInstanceOf(authEmail.EmailNotConfiguredError);
  });
});

describe("session cookie as Better Auth issues it", () => {
  it("is __Host- prefixed, Secure, HttpOnly, SameSite=Lax and Path=/ in production", async () => {
    const { sessionToken } = getCookies(await loadOptions());

    expect(sessionToken.name).toBe(sessionCookieName(true));
    expect(sessionToken.name.startsWith("__Host-")).toBe(true);
    expect(sessionToken.attributes).toMatchObject({
      secure: true,
      httpOnly: true,
      sameSite: "lax",
      path: "/",
    });
    expect(sessionToken.attributes).not.toHaveProperty("domain");
  });

  it("has no prefix and no Secure in development, and stays HttpOnly, SameSite=Lax and Path=/", async () => {
    vi.stubEnv("NODE_ENV", "development");
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "http://localhost:3000");
    const { sessionToken } = getCookies(await loadOptions());

    expect(sessionToken.name).toBe(sessionCookieName(false));
    expect(sessionToken.name).not.toMatch(/^__(Host|Secure)-/);
    expect(sessionToken.attributes).toMatchObject({
      secure: false,
      httpOnly: true,
      sameSite: "lax",
      path: "/",
    });
    expect(sessionToken.attributes).not.toHaveProperty("domain");
  });
});

describe("getAuth", () => {
  it("passes the site origin and the secret to Better Auth", async () => {
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "https://magaza.example.com/tr?x=1");
    const options = await loadOptions();
    expect(options.baseURL).toBe("https://magaza.example.com");
    expect(options.secret).toBe(SECRET);
  });

  it.each([
    ["the secret is missing", "BETTER_AUTH_SECRET", undefined],
    ["the secret is too short", "BETTER_AUTH_SECRET", "kisa"],
    ["the site URL is missing", "NEXT_PUBLIC_SITE_URL", undefined],
  ])("fails without connecting to the database when %s", async (_label, name, value) => {
    vi.stubEnv(name, value);
    const { auth, authEnv } = await loadModules();

    await expect(auth.getAuth()).rejects.toBeInstanceOf(authEnv.AuthEnvError);
    expect(connectDB).not.toHaveBeenCalled();
    expect(betterAuth).not.toHaveBeenCalled();
  });
});

describe("session refresh", () => {
  it("defers the refresh so a GET read writes nothing", async () => {
    const options = await loadOptions();
    expect(options.session?.deferSessionRefresh).toBe(true);
  });
});

describe("account lock on wrong codes", () => {
  it("locks the code step for 15 minutes after 10 wrong codes in a row", async () => {
    await loadOptions();
    expect(twoFactor).toHaveBeenCalledOnce();
    const { accountLockout } = twoFactor.mock.calls[0][0] as TwoFactorOptions;
    expect(accountLockout).toStrictEqual({ enabled: true, maxFailedAttempts: 10, durationSeconds: 15 * 60 });
  });
});

describe("new password accounts", () => {
  const USER_ID = "64b7f0c2a1d2e3f4a5b6c7d8";

  function credentialAccount(overrides: Record<string, unknown> = {}) {
    return { userId: USER_ID, providerId: "credential", accountId: USER_ID, password: "$argon2id$v=19$...", ...overrides };
  }

  /** An endpoint context: the transaction's adapter comes from `getCurrentAdapter`, not from here. */
  function endpointContext() {
    const outsideAdapter = { create: vi.fn() };
    const transactionAdapter = { create: vi.fn().mockResolvedValue({}) };
    getCurrentAdapter.mockResolvedValue(transactionAdapter);
    const context = { path: "/sign-up/email", context: { secretConfig: SECRET, adapter: outsideAdapter } };
    return { context, outsideAdapter, transactionAdapter };
  }

  function writtenRecord(transactionAdapter: { create: ReturnType<typeof vi.fn> }, call = 0) {
    const arg = transactionAdapter.create.mock.calls[call][0] as {
      model: string;
      data: { userId: string; secret: string; backupCodes: string; verified: boolean };
    };
    return arg;
  }

  it("writes the user's twoFactor record through the transaction's adapter", async () => {
    const hook = accountCreateHook(await loadOptions());
    const { context, outsideAdapter, transactionAdapter } = endpointContext();

    const account = credentialAccount();
    expect(await writtenWith(hook, account, context)).toStrictEqual(account);

    expect(getCurrentAdapter).toHaveBeenCalledOnce();
    expect(getCurrentAdapter).toHaveBeenCalledWith(outsideAdapter);
    expect(outsideAdapter.create).not.toHaveBeenCalled();
    expect(transactionAdapter.create).toHaveBeenCalledOnce();
    expect(transactionAdapter.create).toHaveBeenCalledWith({
      model: "twoFactor",
      data: { userId: USER_ID, secret: expect.any(String), backupCodes: expect.any(String), verified: false },
    });
    const { data } = writtenRecord(transactionAdapter);
    expect(Object.keys(data).sort()).toStrictEqual(["backupCodes", "secret", "userId", "verified"]);
  });

  it("stores the secret and backup codes encrypted with the auth secret, never as plain text", async () => {
    const hook = accountCreateHook(await loadOptions());
    const { context, transactionAdapter } = endpointContext();

    await hook(credentialAccount(), context);
    const { data } = writtenRecord(transactionAdapter);

    for (const sealed of [data.secret, data.backupCodes]) {
      expect(sealed).not.toBe("");
      expect(sealed).not.toBe("[]");
      expect(sealed).not.toContain("[]");
      expect(sealed).not.toBe(SECRET);
      expect(sealed).not.toContain(USER_ID);
    }
    expect(data.secret).not.toBe(data.backupCodes);

    // Readable by the plugin with the same key: an empty code list and a random secret.
    expect(await symmetricDecrypt({ key: SECRET, data: data.backupCodes })).toBe("[]");
    const secret = await symmetricDecrypt({ key: SECRET, data: data.secret });
    expect(secret.length).toBeGreaterThanOrEqual(32);
    expect(secret).not.toBe("[]");
  });

  it("writes a different sealed secret and sealed code list for each account", async () => {
    const hook = accountCreateHook(await loadOptions());
    const { context, transactionAdapter } = endpointContext();

    await hook(credentialAccount(), context);
    await hook(credentialAccount({ userId: "64b7f0c2a1d2e3f4a5b6c7d9" }), context);

    const first = writtenRecord(transactionAdapter, 0).data;
    const second = writtenRecord(transactionAdapter, 1).data;
    expect(second.secret).not.toBe(first.secret);
    expect(second.backupCodes).not.toBe(first.backupCodes);
    const [firstSecret, secondSecret] = await Promise.all([
      symmetricDecrypt({ key: SECRET, data: first.secret }),
      symmetricDecrypt({ key: SECRET, data: second.secret }),
    ]);
    expect(secondSecret).not.toBe(firstSecret);
    expect(writtenRecord(transactionAdapter, 1).data.userId).toBe("64b7f0c2a1d2e3f4a5b6c7d9");
  });

  it.each([
    ["a social provider", "google"],
    ["the provider in upper case", "Credential"],
    ["no provider", undefined],
  ])("writes no twoFactor record for %s", async (_label, providerId) => {
    const hook = accountCreateHook(await loadOptions());
    const { context, outsideAdapter, transactionAdapter } = endpointContext();

    await hook(credentialAccount({ providerId }), context);

    expect(getCurrentAdapter).not.toHaveBeenCalled();
    expect(transactionAdapter.create).not.toHaveBeenCalled();
    expect(outsideAdapter.create).not.toHaveBeenCalled();
  });

  it.each([
    ["undefined", undefined],
    ["null", null],
  ])("refuses to create a password account when the endpoint context is %s", async (_label, context) => {
    const hook = accountCreateHook(await loadOptions());

    await expect(hook(credentialAccount(), context)).rejects.toThrow();
    expect(getCurrentAdapter).not.toHaveBeenCalled();
  });

  it("fails the account creation when the twoFactor record cannot be written", async () => {
    const hook = accountCreateHook(await loadOptions());
    const { context, transactionAdapter } = endpointContext();
    const failure = Object.assign(new Error("write failed"), { name: "MongoServerError", code: 112 });
    transactionAdapter.create.mockRejectedValue(failure);

    await expect(hook(credentialAccount(), context)).rejects.toBe(failure);
  });
});
