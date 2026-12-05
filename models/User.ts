import { Schema, model, models, type InferSchemaType, type Model } from "mongoose";
import { ROLES, USER_STATUSES } from "@/types";

/**
 * Users are tenant-scoped except SUPER_ADMIN (companyId null). Because SUPER_ADMIN
 * rows exist, this model does not use the strict tenant plugin; instead every
 * company-facing access goes through scoped(User, ctx) which injects companyId.
 * Auth internals (login by email) are the only unscoped readers.
 */
const UserSchema = new Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 120 },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    passwordHash: { type: String, default: null, select: false },
    /**
     * TOTP second factor. The secret is written at setup but only counts once
     * `totpEnabled` is true - which the person proves by typing a working code,
     * so nobody locks themselves out by enabling 2FA for an app that never
     * scanned the secret. Not selected by default, same reasoning as the
     * password hash: it IS a credential.
     */
    totpSecret: { type: String, default: null, select: false },
    totpEnabled: { type: Boolean, default: false },
    role: { type: String, enum: ROLES, required: true, index: true },
    companyId: { type: Schema.Types.ObjectId, ref: "Company", default: null, index: true },
    teamId: { type: Schema.Types.ObjectId, ref: "Team", default: null },
    /** Working pattern (A90). Null means the company defaults in Settings apply. */
    shiftId: { type: Schema.Types.ObjectId, ref: "Shift", default: null },
    managerId: { type: Schema.Types.ObjectId, ref: "User", default: null },
    avatarUrl: { type: String, default: null },
    /** Storage key behind avatarUrl (A93), kept so the old object can be removed on replacement. */
    avatarKey: { type: String, default: null },
    phone: { type: String, default: null },
    department: { type: String, default: null },
    /** One of Company.designations (A57); free text is kept if the list changes later. */
    designation: { type: String, default: null },
    /** A95: the code people are known by - EMP001, or whatever HR set. Unique inside a company. */
    employeeCode: { type: String, default: null },
    /**
     * The enrolled face, as 128 numbers rather than a photograph (A108).
     *
     * This is biometric data. Under the DPDP Act it needs consent to collect, a
     * reason to keep and deletion on request - so the moment consent was given
     * is stored beside it, and there is an endpoint to remove it. A descriptor
     * cannot be turned back into a picture of a face, but it still identifies
     * one, so it is treated as what it is.
     *
     * Not selected by default: it has no business travelling to a screen with an
     * ordinary user query.
     */
    faceDescriptor: { type: [Number], default: null, select: false },
    faceEnrolledAt: { type: Date, default: null },
    /** How many captures were averaged into it; more is steadier. */
    faceSamples: { type: Number, default: 0 },
    /**
     * Whether a person has actually looked at this enrolment (A120).
     *
     * Without it the check verifies a face against whatever face was pointed at
     * the camera first, and then reports every later swipe as "verified" - which
     * is worse than no check, because it manufactures evidence. Somebody who can
     * recognise the employee has to agree that the enrolled face is theirs.
     *
     * Until that happens the enrolment does not count: the swipe is recorded
     * unverified, exactly as if nobody had enrolled at all. It is never treated
     * as a mismatch, because a person waiting on HR has done nothing wrong.
     */
    faceApproval: { type: String, enum: ["none", "pending", "approved", "rejected"], default: "none" },
    /**
     * The photograph taken at enrolment, so HR has something to look at.
     *
     * The descriptor is 128 numbers and cannot be turned back into a face, so
     * approving without this would be approving a row in a table. Private, read
     * through a link that expires, and deleted with the face.
     */
    facePhotoKey: { type: String, default: null },
    faceApprovedBy: { type: Schema.Types.ObjectId, ref: "User", default: null },
    faceApprovedAt: { type: Date, default: null },
    /** Why it was turned down - the person has to be told something useful. */
    faceReviewNote: { type: String, default: null },
    /**
     * What a payslip has to print besides the money (A103): whose it is, the
     * statutory numbers, and where the payment goes. Kept on the person rather
     * than on the salary structure, because none of it changes when pay changes.
     */
    payrollProfile: {
      fatherOrHusbandName: { type: String, default: null },
      pan: { type: String, default: null },
      uan: { type: String, default: null },
      pfNumber: { type: String, default: null },
      esiNumber: { type: String, default: null },
      /** The company internal reference printed as "REF #". */
      referenceNumber: { type: String, default: null },
      bankName: { type: String, default: null },
      bankIfsc: { type: String, default: null },
      bankAccount: { type: String, default: null },
      paymentMode: { type: String, default: "Savings Account" },
    },
    joiningDate: { type: Date, default: null },

    /* Personal details (A93). All optional: a profile is filled in over time, not at creation. */
    gender: { type: String, enum: ["male", "female", "other", "prefer_not_to_say", null], default: null },
    maritalStatus: { type: String, enum: ["single", "married", "other", "prefer_not_to_say", null], default: null },
    /** A date of birth is a calendar date, so it is stored at midday UTC to survive timezones. */
    dateOfBirth: { type: Date, default: null },
    branch: { type: String, default: null, maxlength: 80 },
    address: { type: String, default: null, maxlength: 400 },
    emergencyContact: {
      name: { type: String, default: null },
      relation: { type: String, default: null },
      phone: { type: String, default: null },
    },
    /**
     * What someone wants changed on a profile they cannot edit themselves. HR sees it, acts on it
     * and clears it - a one-line request rather than a whole ticketing system.
     */
    updateRequest: { type: String, default: null, maxlength: 500 },
    updateRequestAt: { type: Date, default: null },
    status: { type: String, enum: USER_STATUSES, default: "active", index: true },
    lastActiveAt: { type: Date, default: null },
    notificationPrefs: {
      email: { type: Boolean, default: true },
      inApp: { type: Boolean, default: true },
    },
    archivedAt: { type: Date, default: null },
  },
  { timestamps: true },
);

// Unique per company, but only over documents that actually have one: a partial index lets the
// super admin and anyone not yet assigned a code coexist without colliding on null.
UserSchema.index(
  { companyId: 1, employeeCode: 1 },
  { unique: true, partialFilterExpression: { employeeCode: { $type: "string" } } },
);
UserSchema.index({ companyId: 1, status: 1 });
UserSchema.index({ companyId: 1, teamId: 1 });
UserSchema.index({ companyId: 1, managerId: 1 });
UserSchema.index({ companyId: 1, createdAt: -1 });
// Presence fallback (A74): "who in this company was active recently?" runs every 30s per open tab.
UserSchema.index({ companyId: 1, lastActiveAt: -1 });

export type UserDoc = InferSchemaType<typeof UserSchema>;
export const User = (models.User as Model<UserDoc>) ?? model<UserDoc>("User", UserSchema);
