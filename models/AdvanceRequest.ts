import { Schema, Types, model, models, type InferSchemaType, type Model } from "mongoose";
import { tenantGuardPlugin } from "@/lib/db/tenant-plugin";

export const ADVANCE_STATUSES = ["PENDING", "APPROVED", "REJECTED"] as const;

/**
 * A salary advance asked for ahead of payday (A144).
 *
 * Deliberately simpler than leave: no approval chain, because an advance is
 * money and money is payroll's call - it goes straight to whoever holds the
 * payroll grant (HR, the admin), not up through team leads. The decision is a
 * record, not a transfer: paying it and deducting it happen on the payslip,
 * where the Advance adjustment field has always lived.
 */
const AdvanceRequestSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    amount: { type: Number, required: true, min: 1 },
    reason: { type: String, default: null, maxlength: 300 },
    status: { type: String, enum: ADVANCE_STATUSES, default: "PENDING" },
    decidedBy: { type: Schema.Types.ObjectId, ref: "User", default: null },
    decidedAt: { type: Date, default: null },
    /** Why it was turned down, or any condition on the yes - the person is told this. */
    decisionNote: { type: String, default: null, maxlength: 300 },
    /**
     * The payroll month whose payslip deducted this advance, set by the payslip
     * generator when it folds the amount in (A144). Null = approved but not yet
     * recovered. What stops one advance being deducted twice - or never.
     */
    settledPeriod: { type: String, default: null },
  },
  { timestamps: true },
);
AdvanceRequestSchema.plugin(tenantGuardPlugin);
AdvanceRequestSchema.index({ companyId: 1, status: 1 });
AdvanceRequestSchema.index({ companyId: 1, userId: 1, createdAt: -1 });

export type AdvanceRequestDoc = InferSchemaType<typeof AdvanceRequestSchema> & { companyId: Types.ObjectId };
export const AdvanceRequest = (models.AdvanceRequest as Model<AdvanceRequestDoc>) ?? model<AdvanceRequestDoc>("AdvanceRequest", AdvanceRequestSchema);
