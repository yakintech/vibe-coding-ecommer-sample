import { describe, expect, it } from "vitest";
import { EmailNotConfiguredError, sendSignInCode } from "./auth-email";

const MESSAGE = { email: "ayse.yilmaz@example.com", code: "482913" };

describe("sendSignInCode", () => {
  it("refuses to send while the email service does not exist", async () => {
    await expect(sendSignInCode(MESSAGE)).rejects.toBeInstanceOf(EmailNotConfiguredError);
  });

  it("refuses on every call, not only the first", async () => {
    for (let attempt = 0; attempt < 3; attempt += 1) {
      await expect(sendSignInCode({ email: `kisi${attempt}@example.com`, code: "000000" })).rejects.toBeInstanceOf(
        EmailNotConfiguredError,
      );
    }
  });

  it("does not put the address or the code in the error", async () => {
    const error = await sendSignInCode(MESSAGE).then(
      () => null,
      (thrown: unknown) => thrown,
    );
    expect(error).toBeInstanceOf(Error);
    expect((error as Error).name).toBe("EmailNotConfiguredError");
    expect((error as Error).message).not.toContain(MESSAGE.email);
    expect((error as Error).message).not.toContain(MESSAGE.code);
  });
});
