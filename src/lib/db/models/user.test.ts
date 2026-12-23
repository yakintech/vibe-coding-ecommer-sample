import mongoose from "mongoose";
import { describe, expect, it } from "vitest";
import { USER_ROLES } from "@/lib/user-roles";
import { UserModel } from "./user";

/** The validation error of a document, or `null` when it is valid. Runs no query. */
async function validationError(doc: InstanceType<typeof UserModel>) {
  try {
    await doc.validate();
    return null;
  } catch (error) {
    if (error instanceof mongoose.Error.ValidationError) return error;
    throw error;
  }
}

describe("UserModel", () => {
  it("reads the users collection the auth library writes", () => {
    expect(UserModel.collection.collectionName).toBe("users");
  });

  it("has a unique index on email", () => {
    const emailIndexes = UserModel.schema
      .indexes()
      .filter(([fields]) => Object.keys(fields).length === 1 && "email" in fields);

    expect(emailIndexes).toHaveLength(1);
    expect(emailIndexes[0][1]).toMatchObject({ unique: true });
  });

  it("allows only the customer and admin roles", () => {
    expect([...USER_ROLES]).toStrictEqual(["customer", "admin"]);
  });

  it.each(["superadmin", "Admin", "ADMIN", "", "root"])("refuses the role %j", async (role) => {
    const user = new UserModel({ email: "ali@example.com", name: "Ali", role });
    const error = await validationError(user);
    expect(error?.errors.role).toBeDefined();
  });

  it.each(USER_ROLES)("accepts the role %s", async (role) => {
    const user = new UserModel({ email: "ali@example.com", name: "Ali", role });
    expect(await validationError(user)).toBeNull();
  });

  it("starts a new user as a customer with the second step on", () => {
    const user = new UserModel({ email: "ali@example.com", name: "Ali" });
    expect(user.role).toBe("customer");
    expect(user.twoFactorEnabled).toBe(true);
  });

  it("stores the email lower-cased and trimmed", () => {
    const user = new UserModel({ email: "  Ayse.Yilmaz@Example.COM ", name: "Ayşe" });
    expect(user.email).toBe("ayse.yilmaz@example.com");
  });

  it("requires an email and a name", async () => {
    const error = await validationError(new UserModel({}));
    expect(error?.errors.email).toBeDefined();
    expect(error?.errors.name).toBeDefined();
  });
});
