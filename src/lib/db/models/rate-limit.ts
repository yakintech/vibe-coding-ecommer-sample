import "server-only";
import { Schema, model, models, type InferSchemaType } from "mongoose";

// One fixed-window request counter, created and incremented by a single upsert
// (`lib/services/rate-limit.ts`). `key` never holds an IP in clear text (see
// `rateLimitKey`).
const rateLimitSchema = new Schema(
  {
    key: { type: String, required: true },
    windowStart: { type: Date, required: true },
    count: { type: Number, required: true, min: 0 },
    expiresAt: { type: Date, required: true },
  },
  { collection: "rateLimits", versionKey: false },
);

// Exactly one counter per key and window: the upsert's filter, and what turns
// two concurrent first requests into one insert plus one duplicate key error.
rateLimitSchema.index({ key: 1, windowStart: 1 }, { unique: true });
// Old windows are deleted by MongoDB once `expiresAt` has passed.
rateLimitSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export type RateLimit = InferSchemaType<typeof rateLimitSchema>;

const createModel = () => model("RateLimit", rateLimitSchema);

export const RateLimitModel =
  (models.RateLimit as ReturnType<typeof createModel> | undefined) ?? createModel();
