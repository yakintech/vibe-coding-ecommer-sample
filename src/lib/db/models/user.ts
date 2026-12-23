import "server-only";
import { Schema, model, models, type InferSchemaType } from "mongoose";

export const USER_ROLES = ["customer", "admin"] as const;
export type UserRole = (typeof USER_ROLES)[number];

// Credential fields are intentionally absent: the auth library is not chosen yet.
const userSchema = new Schema(
  {
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    name: { type: String, required: true, trim: true },
    role: { type: String, required: true, enum: USER_ROLES, default: "customer" },
  },
  { timestamps: true },
);

export type User = InferSchemaType<typeof userSchema>;

const createModel = () => model("User", userSchema);

export const UserModel =
  (models.User as ReturnType<typeof createModel> | undefined) ?? createModel();
