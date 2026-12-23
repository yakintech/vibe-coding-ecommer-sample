import "server-only";
import { connectDB } from "@/lib/db/connect";
import { RateLimitModel } from "@/lib/db/models/rate-limit";
import {
  isFirstRateLimitRefusal,
  isWithinRateLimit,
  rateLimitExpiresAt,
  rateLimitKey,
  rateLimitSecret,
  rateLimitWindowStart,
  type RateLimitClient,
  type RateLimitPolicy,
} from "@/lib/rate-limit";

/**
 * `firstRefusal`: this is the first refused request of the window, the one to
 * log. For the server only; never send it to the client.
 */
export type RateLimitResult = { allowed: boolean; firstRefusal: boolean };

/**
 * Read at call time, not at import, so `pnpm build` runs without it. Throws
 * when it is missing or too short; the caller then refuses the request.
 */
function readRateLimitSecret(): string {
  return rateLimitSecret(process.env.RATE_LIMIT_SECRET);
}

const DUPLICATE_KEY = 11000;

function isDuplicateKeyError(error: unknown): boolean {
  return (
    typeof error === "object" && error !== null && "code" in error && error.code === DUPLICATE_KEY
  );
}

/**
 * Counts one request from `client` against `policy` and says whether it may
 * go ahead. The request is counted whether or not it is allowed.
 *
 * The counter is created and incremented by one conditional upsert, never read
 * first, so concurrent requests cannot both see room under the limit. When two
 * requests open the same window at once, both upserts try to insert and the
 * unique index on `{ key, windowStart }` refuses one with a duplicate key
 * error; that one is retried once and then finds the counter the other made.
 *
 * Throws when the database fails, or when an IP has to be keyed and
 * `RATE_LIMIT_SECRET` is missing or too short. The caller refuses the request
 * then: a limit that cannot be checked is treated as exceeded.
 */
export async function consumeRateLimit(
  policy: RateLimitPolicy,
  client: RateLimitClient,
  nowMs: number = Date.now(),
): Promise<RateLimitResult> {
  const key = rateLimitKey(policy.scope, client, readRateLimitSecret);
  const windowStart = rateLimitWindowStart(nowMs, policy.windowSeconds);
  const expiresAt = rateLimitExpiresAt(windowStart, policy.windowSeconds);

  await connectDB();

  const increment = () =>
    RateLimitModel.findOneAndUpdate(
      { key, windowStart },
      { $inc: { count: 1 }, $setOnInsert: { expiresAt } },
      { upsert: true, returnDocument: "after" },
    )
      .select({ count: 1 })
      .lean();

  let counter;
  try {
    counter = await increment();
  } catch (error) {
    if (!isDuplicateKeyError(error)) throw error;
    counter = await increment();
  }

  // An upsert with `returnDocument: "after"` always returns the counter.
  if (!counter) throw new Error("The rate limit counter was not returned");

  return {
    allowed: isWithinRateLimit(counter.count, policy.limit),
    firstRefusal: isFirstRateLimitRefusal(counter.count, policy.limit),
  };
}
