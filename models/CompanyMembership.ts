import { Schema, model, models, type InferSchemaType, type Model } from "mongoose";

/**
 * A second (third, fourth...) company somebody works in, and as what (A-group).
 *
 * A person has exactly one home company - `User.companyId`, where they are
 * employed, clock in, and count against the plan's seats. A membership grants
 * them a *role* in another company of the same group: the HR who covers three
 * small sister companies, the head HR who oversees all of them, the group owner
 * who administers each one. They switch companies in the app; while visiting
 * they act with the membership's role, and everything they touch is scoped to
 * that company exactly as a local user's would be.
 *
 * Only oversight roles. An EMPLOYEE or TEAM_LEAD works where they are employed;
 * a MANAGER's scope is built from managerId/team references that live in their
 * home company and would resolve to nobody elsewhere. COMPANY_ADMIN and HR see
 * a company whole, so their role survives the border.
 *
 * Not tenant-guarded: rows are read before the acting company is known - they
 * are what determines it.
 */
export const MEMBERSHIP_ROLES = ["COMPANY_ADMIN", "HR"] as const;

const CompanyMembershipSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    companyId: { type: Schema.Types.ObjectId, ref: "Company", required: true, index: true },
    role: { type: String, enum: MEMBERSHIP_ROLES, required: true },
    grantedBy: { type: Schema.Types.ObjectId, ref: "User", default: null },
  },
  { timestamps: true },
);
CompanyMembershipSchema.index({ userId: 1, companyId: 1 }, { unique: true });

export type CompanyMembershipDoc = InferSchemaType<typeof CompanyMembershipSchema>;
export const CompanyMembership = (models.CompanyMembership as Model<CompanyMembershipDoc>) ?? model<CompanyMembershipDoc>("CompanyMembership", CompanyMembershipSchema);
