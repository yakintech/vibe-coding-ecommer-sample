import "server-only";
import { Schema, model, models, type InferSchemaType } from "mongoose";
import { DEFAULT_USER_ROLE, USER_ROLES } from "@/lib/user-roles";

// The `users` collection is written by Better Auth (src/lib/auth.ts) through
// the MongoDB driver, not through this model, so Mongoose validation does not
// run on those writes. The schema mirrors what the library stores, so reads
// through `UserModel` are typed. Sign-up lowercases the email itself.
//
// The password is not a user field: Better Auth keeps its Argon2id hash in the
// `accounts` collection (`providerId: "credential"`). Sessions, pending
// sign-in steps and codes live in `sessions` and `verifications`.
const userSchema = new Schema(
  {
    email: { type: String, required: true, lowercase: true, trim: true },
    name: { type: String, required: true, trim: true },
    // Granted only in the database or by a script; sign-up always writes the default.
    role: { type: String, required: true, enum: USER_ROLES, default: DEFAULT_USER_ROLE },
    emailVerified: { type: Boolean, required: true, default: false },
    image: { type: String },
    // Every account signs in with an emailed code (see auth-policy.ts).
    twoFactorEnabled: { type: Boolean, required: true, default: true },
  },
  { timestamps: true, collection: "users" },
);

// Better Auth creates the same unique index under this name when it starts.
// Declaring it here with that name makes the two one index instead of two
// definitions that clash (Mongoose would otherwise name it `email_1`).
userSchema.index({ email: 1 }, { unique: true, name: "users_email_uidx" });

export type User = InferSchemaType<typeof userSchema>;

const createModel = () => model("User", userSchema);

export const UserModel =
  (models.User as ReturnType<typeof createModel> | undefined) ?? createModel();
