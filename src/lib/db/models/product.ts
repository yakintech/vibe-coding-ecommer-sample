import "server-only";
import { Schema, model, models, type InferSchemaType } from "mongoose";
import { CATEGORIES } from "@/lib/catalog";

const integer = {
  validator: Number.isInteger,
  message: "{PATH} must be an integer",
};

const variantSchema = new Schema({
  sku: { type: String, required: true, trim: true },
  color: { type: String, required: true, trim: true },
  size: { type: String, required: true, trim: true },
  stock: { type: Number, required: true, min: 0, default: 0, validate: integer },
  // Kuruş. Falls back to the product's basePrice when not set.
  price: { type: Number, min: 0, validate: integer },
});

const productSchema = new Schema(
  {
    name: { type: String, required: true, trim: true },
    slug: { type: String, required: true, unique: true, lowercase: true, trim: true },
    category: { type: String, required: true, enum: CATEGORIES },
    description: { type: String, default: "" },
    images: { type: [String], default: [] },
    // Kuruş.
    basePrice: { type: Number, required: true, min: 0, validate: integer },
    variants: { type: [variantSchema], default: [] },
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true },
);

// Category listing, newest first; its prefix also serves category + isActive lookups.
productSchema.index({ category: 1, isActive: 1, createdAt: -1 });
// Search: active products newest first, ties by `_id` (the search sort). A
// substring, case-insensitive name regex cannot seek in an index, but with
// `name` in the key it is checked on index entries, so only matching products
// are fetched and the results come out in index order without a sort stage.
// Its prefix also serves `listActiveProducts`.
productSchema.index({ isActive: 1, createdAt: -1, _id: -1, name: 1 });
// Unique across products only: MongoDB does not enforce uniqueness between
// elements of the same array, so duplicate SKUs within one product are caught
// by the Zod validator instead.
productSchema.index(
  { "variants.sku": 1 },
  { unique: true, partialFilterExpression: { "variants.sku": { $exists: true } } },
);

export type Product = InferSchemaType<typeof productSchema>;

const createModel = () => model("Product", productSchema);

export const ProductModel =
  (models.Product as ReturnType<typeof createModel> | undefined) ?? createModel();
