import { Schema, model, models, type InferSchemaType, type Model } from "mongoose";

/**
 * A family of companies under one owner (A-group) - "Broaddcast" holding four
 * sub-companies, each a sealed tenant of its own.
 *
 * Deliberately thin: the group is a label and a boundary, not a tenant. No data
 * row ever carries a groupId - everything stays keyed by companyId exactly as
 * before, so grouping two companies changes nothing about what their people can
 * see. What the group *does* gate is people: a cross-company membership may only
 * be granted inside one group, so "HR in three of our companies" can exist and
 * "HR in somebody else's company" cannot.
 */
const CompanyGroupSchema = new Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 120 },
    slug: { type: String, required: true, unique: true, lowercase: true },
  },
  { timestamps: true },
);

export type CompanyGroupDoc = InferSchemaType<typeof CompanyGroupSchema>;
export const CompanyGroup = (models.CompanyGroup as Model<CompanyGroupDoc>) ?? model<CompanyGroupDoc>("CompanyGroup", CompanyGroupSchema);
