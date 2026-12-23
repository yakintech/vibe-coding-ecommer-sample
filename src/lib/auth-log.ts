import type { SessionRejection } from "@/lib/session-policy";

/**
 * Log records for authentication. Each is written as one JSON line on the
 * server. None carries a password, a code, a cookie, a token or an email
 * address, and an error is reduced to its name and code: a database message
 * can quote an email address (duplicate key) or the connection string.
 */

type ErrorSummary = { errorName: string; errorCode?: string | number };

export type AuthLibraryLogLevel = "debug" | "info" | "warn" | "error";

export type AuthLogEntry =
  | ({ event: "auth.session.read_failed" } & ErrorSummary)
  | { event: "auth.session.rejected"; reason: SessionRejection; userId?: string }
  | ({ event: "auth.session.revoke_failed"; reason: SessionRejection } & ErrorSummary)
  | ({ event: "auth.password.verify_failed" } & ErrorSummary)
  | {
      event: "auth.library";
      level: AuthLibraryLogLevel;
      message: string;
      errors?: ErrorSummary[];
    };

const MAX_MESSAGE_LENGTH = 300;

/**
 * Masks every whitespace-separated word that contains `@`, so an email address
 * the library puts in a message never reaches the log. Masking the whole word
 * also hides an address wrapped in punctuation (`<a@b.c>`, `a@b.c,`).
 */
function maskEmailLikeWords(text: string): string {
  return text
    .split(/(\s+)/)
    .map((part) => (part.includes("@") ? "[email]" : part))
    .join("");
}

/** Reading the session threw. The visitor is treated as signed out. */
export function sessionReadFailedLogEntry(error: unknown): AuthLogEntry {
  return { event: "auth.session.read_failed", ...summarizeError(error) };
}

/**
 * The library returned a session that `decideSession` refused. `userId` is
 * the database id from that record, given only when the record could be
 * parsed; it is never taken from the request.
 */
export function sessionRejectedLogEntry(reason: SessionRejection, userId?: string): AuthLogEntry {
  return userId === undefined
    ? { event: "auth.session.rejected", reason }
    : { event: "auth.session.rejected", reason, userId };
}

/**
 * A refused session could not be deleted (`getSession` in a Server Action).
 * It stays refused; it is left to expire.
 */
export function sessionRevokeFailedLogEntry(reason: SessionRejection, error: unknown): AuthLogEntry {
  return { event: "auth.session.revoke_failed", reason, ...summarizeError(error) };
}

/** A stored password hash could not be checked (not a hash we wrote). The password is refused. */
export function passwordVerifyFailedLogEntry(error: unknown): AuthLogEntry {
  return { event: "auth.password.verify_failed", ...summarizeError(error) };
}

/**
 * What the auth library reports through its logger. The message is its own
 * text, shortened and with anything email-shaped masked. Of the extra
 * arguments only errors are kept, each as name and code; other values can hold
 * user data and are dropped.
 */
export function authLibraryLogEntry(
  level: AuthLibraryLogLevel,
  message: unknown,
  args: readonly unknown[],
): AuthLogEntry {
  const text = typeof message === "string" ? message : "";
  const entry: AuthLogEntry = {
    event: "auth.library",
    level,
    // Masked before shortening, so a cut cannot leave half an address unmasked.
    message: maskEmailLikeWords(text).slice(0, MAX_MESSAGE_LENGTH),
  };
  const errors = args.filter((arg) => arg instanceof Error).map(summarizeError);
  if (errors.length > 0) entry.errors = errors;
  return entry;
}

function summarizeError(error: unknown): ErrorSummary {
  const summary: ErrorSummary = {
    errorName: error instanceof Error ? error.name : "UnknownError",
  };
  if (typeof error === "object" && error !== null && "code" in error) {
    const { code } = error;
    if (typeof code === "string" || typeof code === "number") summary.errorCode = code;
  }
  return summary;
}
