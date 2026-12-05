import { Schema, model, models, type InferSchemaType, type Model } from "mongoose";
import { Errors, ApiError } from "@/lib/api/errors";

/**
 * Two layers, because each covers the other's blind spot.
 *
 * The in-memory sliding window is free and instant, but its counters live in
 * this process: on a platform that runs several instances, "ten a minute" was
 * ten per instance and reset whenever one recycled - which made the limiter a
 * speed bump rather than a gate.
 *
 * The shared layer is a fixed window in MongoDB, keyed by `${key}:${bucket}`
 * and bumped with one atomic $inc, so every instance sees one count. It costs a
 * database round trip, which is fine: this runs on logins and uploads, not on
 * every request. A database outage must never lock everybody out, so a failed
 * shared check degrades to memory-only rather than refusing.
 */
const buckets = new Map<string, number[]>();

const RateLimitSchema = new Schema(
  {
    key: { type: String, required: true, unique: true },
    count: { type: Number, default: 0 },
    expiresAt: { type: Date, required: true },
  },
  { timestamps: false },
);
RateLimitSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
type RateLimitDoc = InferSchemaType<typeof RateLimitSchema>;
const RateLimitBucket = (models.RateLimitBucket as Model<RateLimitDoc>) ?? model<RateLimitDoc>("RateLimitBucket", RateLimitSchema);

async function bump(key: string, windowMs: number): Promise<number> {
  const bucket = Math.floor(Date.now() / windowMs);
  const filter = { key: `${key}:${bucket}` };
  const update = { $inc: { count: 1 }, $setOnInsert: { expiresAt: new Date((bucket + 2) * windowMs) } };
  try {
    const doc = await RateLimitBucket.findOneAndUpdate(filter, update, { upsert: true, returnDocument: "after" }).lean();
    return doc?.count ?? 0;
  } catch (err) {
    // Two first requests can race the upsert; the loser retries onto the now-existing row.
    if ((err as { code?: number }).code === 11000) {
      const doc = await RateLimitBucket.findOneAndUpdate(filter, update, { returnDocument: "after" }).lean();
      return doc?.count ?? 0;
    }
    throw err;
  }
}

export async function rateLimit(key: string, limit = 10, windowMs = 60_000): Promise<void> {
  const now = Date.now();
  const arr = (buckets.get(key) ?? []).filter((t) => now - t < windowMs);
  if (arr.length >= limit) {
    buckets.set(key, arr);
    throw Errors.rateLimited();
  }
  arr.push(now);
  buckets.set(key, arr);
  if (buckets.size > 10_000) {
    for (const [k, v] of buckets) if (v.every((t) => now - t >= windowMs)) buckets.delete(k);
  }

  try {
    if ((await bump(key, windowMs)) > limit) throw Errors.rateLimited();
  } catch (err) {
    if (err instanceof ApiError) throw err;
    // The shared store being unreachable is an availability problem already;
    // turning it into "nobody can sign in" would be a second one.
    console.error("[rate-limit] shared counter unavailable, memory-only for this request", err);
  }
}
