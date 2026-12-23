import "server-only";
import {
  cartItemCount,
  countCartItems,
  maxLineQuantity,
  MAX_CART_LINES,
  planAddToCart,
  type AddToCartRejection,
} from "@/lib/cart";
import { emptyCartView, toCartView, type CartView } from "@/lib/cart-view";
import { connectDB } from "@/lib/db/connect";
import { CartModel } from "@/lib/db/models/cart";
import { ProductModel } from "@/lib/db/models/product";
import { addToCartInputSchema, guestIdSchema } from "@/lib/validators/cart";

/** Who a cart belongs to. Only guest carts exist until an auth library is chosen. */
export type CartOwner = { guestId: string } | { userId: string };

export type AddToCartResult =
  | { ok: true; /** Total units in the cart after the add. */ itemCount: number }
  | { ok: false; reason: "invalid-input" | "not-found" | AddToCartRejection };

// Each attempt is two conditional writes. A retry is only needed when another
// request changes the same cart in between, so a few attempts are plenty.
const MAX_ATTEMPTS = 3;
const DUPLICATE_KEY = 11000;

function isDuplicateKeyError(error: unknown): boolean {
  return (
    typeof error === "object" && error !== null && "code" in error && error.code === DUPLICATE_KEY
  );
}

/**
 * Adds `quantity` of the variant `sku` to the owner's cart, creating the cart
 * if needed. Adding does not reserve stock: the stock check here is a courtesy,
 * the binding one happens at checkout.
 *
 * `input` is untrusted and parsed here. No write decision is made from a prior
 * read: both writes carry their own conditions, so concurrent adds cannot lose
 * a unit or pass a limit.
 *
 * The append step relies on the unique index on `guestId`: when the cart exists
 * but does not match, the upsert must fail with a duplicate key instead of
 * inserting a second cart. Without that index the limits do not hold.
 */
export async function addToCart(owner: CartOwner, input: unknown): Promise<AddToCartResult> {
  if (!("guestId" in owner)) {
    throw new Error("Member carts are not implemented yet");
  }

  const parsedGuestId = guestIdSchema.safeParse(owner.guestId);
  const parsedInput = addToCartInputSchema.safeParse(input);
  if (!parsedGuestId.success || !parsedInput.success) {
    return { ok: false, reason: "invalid-input" };
  }
  const guestId = parsedGuestId.data;
  const { sku, quantity } = parsedInput.data;

  await connectDB();

  const product = await ProductModel.findOne({ "variants.sku": sku, isActive: true })
    .select({ variants: 1 })
    .lean();
  const variant = product?.variants.find((candidate) => candidate.sku === sku);
  if (!product || !variant) return { ok: false, reason: "not-found" };

  // Refuse what could never fit, before touching the cart.
  const alone = planAddToCart([], sku, quantity, variant.stock);
  if (!alone.ok) return alone;

  const lineCeiling = maxLineQuantity(variant.stock);

  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
    // 1. The cart already has this SKU and the new total still fits: raise it.
    let cart = await CartModel.findOneAndUpdate(
      { guestId, items: { $elemMatch: { sku, quantity: { $lte: lineCeiling - quantity } } } },
      { $inc: { "items.$.quantity": quantity } },
      { returnDocument: "after" },
    )
      .select({ items: 1 })
      .lean();

    // 2. The cart lacks this SKU and has room: append a line, creating the cart if needed.
    if (!cart) {
      try {
        cart = await CartModel.findOneAndUpdate(
          {
            guestId,
            "items.sku": { $ne: sku },
            [`items.${MAX_CART_LINES - 1}`]: { $exists: false },
          },
          { $push: { items: { productId: product._id, sku, quantity } } },
          { returnDocument: "after", upsert: true },
        )
          .select({ items: 1 })
          .lean();
      } catch (error) {
        // The cart exists but did not match (SKU present or cart full), or a
        // concurrent request created it first. The read below tells which.
        if (!isDuplicateKeyError(error)) throw error;
      }
    }

    if (cart) return { ok: true, itemCount: countCartItems(cart.items) };

    // Neither write applied. Read only to explain why, never to decide a write.
    const current = await CartModel.findOne({ guestId }).select({ items: 1 }).lean();
    const plan = planAddToCart(current?.items ?? [], sku, quantity, variant.stock);
    if (!plan.ok) return plan;
    // The cart changed under us and the add fits now: try again.
  }

  throw new Error("Could not update the cart after several attempts");
}

/**
 * Total units in the owner's cart, or `0` when there is no cart. Only reads:
 * never creates a cart. A guest id that is not shaped like one we issue is
 * treated as "no cart" and never reaches the query.
 */
export async function getCartItemCount(owner: CartOwner): Promise<number> {
  if (!("guestId" in owner)) {
    throw new Error("Member carts are not implemented yet");
  }

  const parsedGuestId = guestIdSchema.safeParse(owner.guestId);
  if (!parsedGuestId.success) return 0;

  await connectDB();

  const cart = await CartModel.findOne({ guestId: parsedGuestId.data })
    .select({ _id: 0, "items.quantity": 1 })
    .lean();
  return cartItemCount(cart);
}

/** Only what `toCartView` reads, and only the first image. */
const CART_VIEW_PRODUCT_PROJECTION = {
  name: 1,
  slug: 1,
  images: { $slice: 1 },
  basePrice: 1,
  isActive: 1,
  "variants.sku": 1,
  "variants.color": 1,
  "variants.size": 1,
  "variants.stock": 1,
  "variants.price": 1,
} as const;

/**
 * The owner's cart with its lines priced from the database at read time; an
 * empty cart when there is none. Only reads: never creates a cart. A guest id
 * that is not shaped like one we issue is treated as "no cart" and never
 * reaches the query.
 *
 * Inactive and deleted products are read too, so their lines can be shown as
 * unavailable instead of disappearing. Product ids come from the stored cart,
 * never from input. The result is per visitor: never call this inside
 * `"use cache"`.
 */
export async function getCartView(owner: CartOwner): Promise<CartView> {
  if (!("guestId" in owner)) {
    throw new Error("Member carts are not implemented yet");
  }

  const parsedGuestId = guestIdSchema.safeParse(owner.guestId);
  if (!parsedGuestId.success) return emptyCartView();

  await connectDB();

  const cart = await CartModel.findOne({ guestId: parsedGuestId.data })
    .select({ _id: 0, items: 1 })
    .lean();
  const items = cart?.items ?? [];
  if (items.length === 0) return emptyCartView();

  const productIds = [...new Set(items.map((item) => item.productId.toString()))];
  const products = await ProductModel.find({ _id: { $in: productIds } })
    .select(CART_VIEW_PRODUCT_PROJECTION)
    .lean();

  return toCartView(items, products);
}
