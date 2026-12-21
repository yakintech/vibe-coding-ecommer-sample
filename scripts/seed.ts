// Inserts a few sample products for local development. Safe to re-run: upserts by slug.
// Usage: pnpm db:seed
import mongoose from "mongoose";
import { SIZES_BY_CATEGORY, type Category } from "@/lib/catalog";
import { connectDB } from "@/lib/db/connect";
import { ProductModel } from "@/lib/db/models/product";
import { slugify } from "@/lib/slug";
import { productInputSchema } from "@/lib/validators/product";

type Seed = {
  name: string;
  category: Category;
  description: string;
  basePrice: number;
  skuPrefix: string;
  colors: string[];
};

const seeds: Seed[] = [
  {
    name: "Basic Tişört",
    category: "tshirt",
    description: "%100 pamuk, düz kesim basic tişört.",
    basePrice: 34990,
    skuPrefix: "TS-BASIC",
    colors: ["Siyah", "Beyaz"],
  },
  {
    name: "Oversize Baskılı Tişört",
    category: "tshirt",
    description: "Oversize kalıp, önü baskılı tişört.",
    basePrice: 49990,
    skuPrefix: "TS-OVER",
    colors: ["Antrasit"],
  },
  {
    name: "Çizgili Soket Çorap",
    category: "socks",
    description: "Penye, çizgili soket çorap.",
    basePrice: 8990,
    skuPrefix: "SK-CIZGI",
    colors: ["Lacivert", "Gri"],
  },
  {
    name: "Üçlü Patik Çorap Paketi",
    category: "socks",
    description: "Üç çift patik çoraptan oluşan paket.",
    basePrice: 19990,
    skuPrefix: "SK-PATIK3",
    colors: ["Beyaz"],
  },
];

async function main() {
  await connectDB();

  for (const seed of seeds) {
    const product = productInputSchema.parse({
      name: seed.name,
      slug: slugify(seed.name),
      category: seed.category,
      description: seed.description,
      basePrice: seed.basePrice,
      variants: seed.colors.flatMap((color) =>
        SIZES_BY_CATEGORY[seed.category].map((size) => ({
          sku: `${seed.skuPrefix}-${slugify(color)}-${size}`.toUpperCase(),
          color,
          size,
          stock: 20,
        })),
      ),
    });

    await ProductModel.updateOne({ slug: product.slug }, { $set: product }, { upsert: true });
    console.log(`seeded ${product.slug} (${product.variants.length} variants)`);
  }
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => mongoose.disconnect());
