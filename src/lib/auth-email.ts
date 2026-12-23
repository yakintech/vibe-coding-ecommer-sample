import "server-only";

/** Thrown by every send until the email service exists. */
export class EmailNotConfiguredError extends Error {
  constructor() {
    super("Email delivery is not configured");
    this.name = "EmailNotConfiguredError";
  }
}

export type SignInCodeMessage = {
  /** Address of the account that is signing in. Never log it unmasked. */
  email: string;
  /** The one-time code. Never log it. */
  code: string;
};

/**
 * Sends the one-time code that completes a sign-in. Every email the auth flow
 * sends goes through here.
 *
 * The email service is not written yet (issue #51), so this always throws:
 * no code is delivered and no sign-in can be completed.
 */
export async function sendSignInCode(message: SignInCodeMessage): Promise<void> {
  void message;
  throw new EmailNotConfiguredError();
}
