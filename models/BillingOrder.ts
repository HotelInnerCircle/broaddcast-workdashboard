import { Schema, model, models, type InferSchemaType, type Model } from "mongoose";

/**
 * A checkout order as this server created it.
 *
 * The provider's success callback proves only "this payment belongs to this
 * order" - the signature covers orderId|paymentId and nothing else. What the
 * order was *for* (which company, which plan, which cycle, how much) must come
 * from here, written at checkout, or the browser gets to invent it: pay for
 * the cheapest monthly plan, confirm the dearest yearly one.
 *
 * `status` makes confirmation one-shot: the flip from created to paid is an
 * atomic findOneAndUpdate, so the same order cannot activate a plan twice.
 */
const BillingOrderSchema = new Schema(
  {
    companyId: { type: Schema.Types.ObjectId, ref: "Company", required: true, index: true },
    planId: { type: Schema.Types.ObjectId, ref: "Plan", required: true },
    cycle: { type: String, enum: ["monthly", "yearly"], required: true },
    amount: { type: Number, required: true },
    currency: { type: String, default: "INR" },
    orderId: { type: String, required: true, unique: true },
    status: { type: String, enum: ["created", "paid"], default: "created" },
    paymentId: { type: String, default: null },
  },
  { timestamps: true },
);
// Abandoned checkouts sweep themselves out after 30 days; paid ones are kept.
BillingOrderSchema.index({ createdAt: 1 }, { expireAfterSeconds: 30 * 86_400, partialFilterExpression: { status: "created" } });

export type BillingOrderDoc = InferSchemaType<typeof BillingOrderSchema>;
export const BillingOrder = (models.BillingOrder as Model<BillingOrderDoc>) ?? model<BillingOrderDoc>("BillingOrder", BillingOrderSchema);
