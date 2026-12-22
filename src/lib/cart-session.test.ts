import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { cookies, cookieGet, cookieSet, cookieDelete, randomBytesSpy, randomUUIDSpy } = vi.hoisted(
  () => ({
    cookies: vi.fn(),
    cookieGet: vi.fn(),
    cookieSet: vi.fn(),
    cookieDelete: vi.fn(),
    randomBytesSpy: vi.fn(),
    randomUUIDSpy: vi.fn(),
  }),
);

vi.mock("next/headers", () => ({ cookies }));
vi.mock("node:crypto", async (importOriginal) => {
  const actual = await importOriginal<typeof import("node:crypto")>();
  return {
    ...actual,
    randomBytes: (size: number) => {
      randomBytesSpy(size);
      return actual.randomBytes(size);
    },
    randomUUID: () => {
      randomUUIDSpy();
      return actual.randomUUID();
    },
  };
});

import { guestIdSchema } from "@/lib/validators/cart";
import {
  createGuestId,
  guestCookieName,
  guestCookieOptions,
  parseGuestId,
  readGuestId,
  writeGuestId,
} from "./cart-session";

const THIRTY_DAYS_IN_SECONDS = 30 * 24 * 60 * 60;
const VALID_ID = "3f0c2a4e-9b1d-4c7a-8e2f-5a6b7c8d9e0f";

/** The browser's cookies for one test, by name. Values are `unknown` so a test can plant a hostile one. */
let jar: Map<string, unknown>;

beforeEach(() => {
  vi.resetAllMocks();
  jar = new Map();
  cookieGet.mockImplementation((name: string) =>
    jar.has(name) ? { name, value: jar.get(name) } : undefined,
  );
  cookies.mockResolvedValue({ get: cookieGet, set: cookieSet, delete: cookieDelete });
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

function expectNoCookieWrite() {
  expect(cookieSet).not.toHaveBeenCalled();
  expect(cookieDelete).not.toHaveBeenCalled();
}

describe("guestCookieName", () => {
  it("is guestId outside production", () => {
    expect(guestCookieName(false)).toBe("guestId");
  });

  it("carries the __Host- prefix in production", () => {
    expect(guestCookieName(true)).toBe("__Host-guestId");
  });
});

describe("guestCookieOptions", () => {
  it("is HttpOnly, SameSite=Lax, Path=/ and lives 30 days, without Secure, outside production", () => {
    expect(guestCookieOptions(false)).toEqual({
      httpOnly: true,
      secure: false,
      sameSite: "lax",
      path: "/",
      maxAge: THIRTY_DAYS_IN_SECONDS,
    });
  });

  it("adds Secure in production and keeps everything else", () => {
    expect(guestCookieOptions(true)).toEqual({
      httpOnly: true,
      secure: true,
      sameSite: "lax",
      path: "/",
      maxAge: THIRTY_DAYS_IN_SECONDS,
    });
  });

  it("sets no Domain, which a __Host- cookie must not have", () => {
    expect(guestCookieOptions(true)).not.toHaveProperty("domain");
  });
});

describe("createGuestId", () => {
  it("produces an id in the shape guestIdSchema accepts", () => {
    const id = createGuestId();
    expect(guestIdSchema.safeParse(id).success).toBe(true);
    expect(parseGuestId(id)).toBe(id);
  });

  it("carries at least 128 bits", () => {
    // The allowed alphabet has 64 symbols, so a character holds at most 6 bits.
    expect(createGuestId().length * 6).toBeGreaterThanOrEqual(128);
  });

  it("draws from node:crypto and never from Math.random", () => {
    const mathRandom = vi.spyOn(Math, "random");
    createGuestId();
    expect(mathRandom).not.toHaveBeenCalled();
    expect(randomBytesSpy.mock.calls.length + randomUUIDSpy.mock.calls.length).toBeGreaterThan(0);
  });

  it("asks for at least 16 random bytes when it uses randomBytes", () => {
    createGuestId();
    for (const [size] of randomBytesSpy.mock.calls) {
      expect(size).toBeGreaterThanOrEqual(16);
    }
  });

  it("does not repeat itself", () => {
    const ids = Array.from({ length: 500 }, () => createGuestId());
    expect(new Set(ids).size).toBe(ids.length);
  });
});

describe("parseGuestId", () => {
  it.each([
    ["a UUID", VALID_ID],
    ["a base64url value", "aB3_-".repeat(8)],
  ])("returns %s unchanged", (_label, id) => {
    expect(parseGuestId(id)).toBe(id);
  });

  it.each([
    ["an empty string", ""],
    ["a too short value", "abc"],
    ["a too long value", "a".repeat(500)],
    ["a value with a dollar sign", "aaaaaaaaaaaaaaaa$ne"],
    ["a value with a dot", "aaaaaaaaaaaaaaaa.bbbb"],
    ["a value with a space inside", "aaaaaaaa aaaaaaaaaaaa"],
    ["a valid id padded with spaces", ` ${VALID_ID} `],
    ["a valid id followed by a newline", `${VALID_ID}\n`],
    ["a value with Turkish letters", "şğıİçöüşğıİçöüşğıİçöü"],
    ["JSON text of an operator", '{"$ne":null}'],
    ["an operator object", { $ne: null }],
    ["an object that stringifies to a valid id", { toString: () => VALID_ID }],
    ["an array holding a valid id", [VALID_ID]],
    ["a number", 1234567890123456],
    ["null", null],
    ["undefined", undefined],
  ])("treats %s as absent", (_label, raw) => {
    expect(parseGuestId(raw)).toBeNull();
  });
});

describe("readGuestId", () => {
  it("returns the id stored in the guestId cookie", async () => {
    jar.set("guestId", VALID_ID);
    expect(await readGuestId()).toBe(VALID_ID);
  });

  it("returns null when the visitor has no cookie", async () => {
    expect(await readGuestId()).toBeNull();
  });

  it.each([
    ["empty", ""],
    ["too short", "abc"],
    ["too long", "a".repeat(500)],
    ["with a forbidden character", "aaaaaaaaaaaaaaaa$ne"],
    ["an operator object", { $ne: null }],
  ])("returns null for a cookie value that is %s", async (_label, value) => {
    jar.set("guestId", value);
    expect(await readGuestId()).toBeNull();
  });

  it("never writes a cookie, whether one exists, is malformed or is missing", async () => {
    await readGuestId();
    jar.set("guestId", VALID_ID);
    await readGuestId();
    jar.set("guestId", "abc");
    await readGuestId();
    expectNoCookieWrite();
  });

  it("reads the __Host- cookie in production", async () => {
    vi.stubEnv("NODE_ENV", "production");
    jar.set("__Host-guestId", VALID_ID);
    expect(await readGuestId()).toBe(VALID_ID);
  });

  it("ignores an unprefixed guestId cookie in production", async () => {
    vi.stubEnv("NODE_ENV", "production");
    jar.set("guestId", VALID_ID);
    expect(await readGuestId()).toBeNull();
  });

  it("ignores a __Host- cookie outside production", async () => {
    jar.set("__Host-guestId", VALID_ID);
    expect(await readGuestId()).toBeNull();
  });
});

describe("writeGuestId", () => {
  it("stores the id under guestId with the non-production attributes", async () => {
    await writeGuestId(VALID_ID);
    expect(cookieSet).toHaveBeenCalledTimes(1);
    expect(cookieSet).toHaveBeenCalledWith("guestId", VALID_ID, {
      httpOnly: true,
      secure: false,
      sameSite: "lax",
      path: "/",
      maxAge: THIRTY_DAYS_IN_SECONDS,
    });
  });

  it("stores the id under __Host-guestId with Secure in production", async () => {
    vi.stubEnv("NODE_ENV", "production");
    await writeGuestId(VALID_ID);
    expect(cookieSet).toHaveBeenCalledTimes(1);
    expect(cookieSet).toHaveBeenCalledWith("__Host-guestId", VALID_ID, {
      httpOnly: true,
      secure: true,
      sameSite: "lax",
      path: "/",
      maxAge: THIRTY_DAYS_IN_SECONDS,
    });
  });
});
