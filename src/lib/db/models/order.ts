import "server-only";
import { Schema, model, models, type InferSchemaType } from "mongoose";

export const ORDER_STATUSES = [
  "pending",
  "paid",
  "shipped",
  "delivered",
  "cancelled",
  "refunded",
] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number];

const integer = {
  validator: Number.isInteger,
  message: "{PATH} must be an integer",
};
const amount = { type: Number, required: true, min: 0, validate: integer } as const;

// A snapshot of what was bought: name, variant and unit price are copied at
// order time so later product edits never change a past order.
const orderItemSchema = new Schema(
  {
    productId: { type: Schema.Types.ObjectId, ref: "Product", required: true },
    sku: { type: String, required: true },
    name: { type: String, required: true },
    color: { type: String, required: true },
    size: { type: String, required: true },
    unitPrice: amount,
    quantity: { type: Number, required: true, min: 1, validate: integer },
  },
  { _id: false },
);

const addressSchema = new Schema(
  {
    fullName: { type: String, required: true },
    phone: { type: String, required: true },
    line1: { type: String, required: true },
    district: { type: String, required: true },
    city: { type: String, required: true },
    postalCode: { type: String },
  },
  { _id: false },
);

// All amounts are in kuruş.
const orderSchema = new Schema(
  {
    // Absent for guest orders.
    userId: { type: Schema.Types.ObjectId, ref: "User" },
    email: { type: String, required: true, lowercase: true, trim: true },
    items: {
      type: [orderItemSchema],
      required: true,
      validate: {
        validator: (items: unknown[]) => items.length > 0,
        message: "An order needs at least one item",
      },
    },
    subtotal: amount,
    shippingFee: amount,
    total: amount,
    status: { type: String, required: true, enum: ORDER_STATUSES, default: "pending" },
    shippingAddress: { type: addressSchema, required: true },
    // Set by the payment webhook; unique so a repeated webhook cannot pay twice.
    paymentReference: { type: String },
  },
  { timestamps: true },
);

orderSchema.index({ userId: 1, createdAt: -1 });
orderSchema.index({ status: 1, createdAt: -1 });
orderSchema.index(
  { paymentReference: 1 },
  { unique: true, partialFilterExpression: { paymentReference: { $exists: true } } },
);

export type Order = InferSchemaType<typeof orderSchema>;

const createModel = () => model("Order", orderSchema);

export const OrderModel =
  (models.Order as ReturnType<typeof createModel> | undefined) ?? createModel();
