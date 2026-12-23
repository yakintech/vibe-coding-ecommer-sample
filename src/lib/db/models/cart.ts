import "server-only";
import { Schema, model, models, type InferSchemaType } from "mongoose";
import { GUEST_CART_TTL_SECONDS } from "@/lib/cart";

const cartItemSchema = new Schema(
  {
    productId: { type: Schema.Types.ObjectId, ref: "Product", required: true },
    sku: { type: String, required: true },
    quantity: { type: Number, required: true, min: 1, validate: Number.isInteger },
  },
  { _id: false },
);

// A cart belongs to either a signed-in user (userId) or a guest (guestId from a cookie).
// Prices are never stored here; they are read from the product at render and checkout time.
const cartSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: "User" },
    guestId: { type: String },
    items: { type: [cartItemSchema], default: [] },
  },
  { timestamps: true },
);

cartSchema.index(
  { userId: 1 },
  { unique: true, partialFilterExpression: { userId: { $exists: true } } },
);
cartSchema.index(
  { guestId: 1 },
  { unique: true, partialFilterExpression: { guestId: { $exists: true } } },
);

// Abandoned guest carts expire after their last change. Member carts are kept.
cartSchema.index(
  { updatedAt: 1 },
  {
    expireAfterSeconds: GUEST_CART_TTL_SECONDS,
    partialFilterExpression: { guestId: { $exists: true } },
  },
);

export type Cart = InferSchemaType<typeof cartSchema>;

const createModel = () => model("Cart", cartSchema);

export const CartModel =
  (models.Cart as ReturnType<typeof createModel> | undefined) ?? createModel();
