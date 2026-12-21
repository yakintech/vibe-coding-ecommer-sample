import { z } from "zod";
import { CATEGORIES, isValidSize } from "@/lib/catalog";

const kurus = z.number().int().nonnegative();

export const variantInputSchema = z.object({
  sku: z.string().trim().min(1),
  color: z.string().trim().min(1),
  size: z.string().trim().min(1),
  stock: z.number().int().nonnegative(),
  price: kurus.optional(),
});

export const productInputSchema = z
  .object({
    name: z.string().trim().min(1),
    slug: z
      .string()
      .trim()
      .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "Slug may only contain a-z, 0-9 and hyphens"),
    category: z.enum(CATEGORIES),
    description: z.string().default(""),
    images: z.array(z.string()).default([]),
    basePrice: kurus,
    variants: z.array(variantInputSchema).default([]),
    isActive: z.boolean().default(true),
  })
  .superRefine((product, ctx) => {
    const seenSkus = new Set<string>();
    product.variants.forEach((variant, index) => {
      if (!isValidSize(product.category, variant.size)) {
        ctx.addIssue({
          code: "custom",
          path: ["variants", index, "size"],
          message: `"${variant.size}" is not a valid size for ${product.category}`,
        });
      }
      if (seenSkus.has(variant.sku)) {
        ctx.addIssue({
          code: "custom",
          path: ["variants", index, "sku"],
          message: `Duplicate SKU "${variant.sku}"`,
        });
      }
      seenSkus.add(variant.sku);
    });
  });

export type ProductInput = z.infer<typeof productInputSchema>;
