import "server-only";
import { randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import { GUEST_CART_TTL_SECONDS } from "@/lib/cart";
import { guestIdSchema } from "@/lib/validators/cart";

/**
 * The guest cart cookie. `__Host-` pins it to this exact host over HTTPS, which
 * plain `http://localhost` cannot satisfy, so the prefix is production-only.
 */
export function guestCookieName(isProduction: boolean): string {
  return isProduction ? "__Host-guestId" : "guestId";
}

export function guestCookieOptions(isProduction: boolean) {
  return {
    httpOnly: true,
    secure: isProduction,
    sameSite: "lax",
    path: "/",
    maxAge: GUEST_CART_TTL_SECONDS,
  } as const;
}

/**
 * The cookie value comes back from the browser and is as untrusted as any
 * other input. A value that is not shaped like an id we issue is treated as
 * absent, so it never reaches a query filter.
 */
export function parseGuestId(raw: unknown): string | null {
  const parsed = guestIdSchema.safeParse(raw);
  return parsed.success ? parsed.data : null;
}

/** 256 random bits, URL-safe. */
export function createGuestId(): string {
  return randomBytes(32).toString("base64url");
}

function isProduction(): boolean {
  return process.env.NODE_ENV === "production";
}

/** The visitor's guest cart id, or `null` when there is no usable cookie. Never writes. */
export async function readGuestId(): Promise<string | null> {
  const cookieStore = await cookies();
  return parseGuestId(cookieStore.get(guestCookieName(isProduction()))?.value);
}

/**
 * Stores the guest cart id for another 30 days. Cookies cannot be written
 * during render: call this only from a Server Action.
 */
export async function writeGuestId(guestId: string): Promise<void> {
  const production = isProduction();
  const cookieStore = await cookies();
  cookieStore.set(guestCookieName(production), guestId, guestCookieOptions(production));
}
