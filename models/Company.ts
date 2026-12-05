import { Schema, model, models, type InferSchemaType, type Model } from "mongoose";
import { COMPANY_STATUSES, WEEKDAYS } from "@/types";

const CompanySchema = new Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 120 },
    slug: { type: String, required: true, unique: true, lowercase: true },
    logoUrl: { type: String, default: null },
    timezone: { type: String, default: "Asia/Kolkata" },
    currency: { type: String, default: "INR" },
    workingHours: {
      start: { type: String, default: "09:00" },
      end: { type: String, default: "18:00" },
    },
    workingDays: { type: [String], enum: WEEKDAYS, default: ["mon", "tue", "wed", "thu", "fri"] },
    lateThresholdMinutes: { type: Number, default: 15, min: 0, max: 240 },
    defaultTaskStatus: { type: String, default: "To Do" },

    /*
     * Employee codes (A95). The next number is held here and handed out with an atomic $inc, so
     * two people added at the same moment cannot receive the same code.
     */
    employeeCodePrefix: { type: String, default: "EMP", maxlength: 8 },
    employeeCodePadding: { type: Number, default: 3, min: 1, max: 8 },
    employeeCodeNext: { type: Number, default: 1, min: 1 },
    /**
     * The day of the month a payroll cycle opens (A102). 1 is a plain calendar
     * month; 26 means the 26th to the 25th, which is common so that attendance
     * closes with a few days in hand before payday. Everything that has to agree
     * about which month a day belongs to - the ledger, loss of pay, payslips -
     * derives from this one number.
     */
    payrollStartDay: { type: Number, default: 1, min: 1, max: 31 },
    /**
     * Who has to agree to a leave request or an off-site swipe, in order (A104).
     *
     * The admin sets this; the default is team lead, then manager, then HR.
     * A step is only used when there is somebody distinct to fill it, so a person
     * with no team lead simply starts at their manager.
     *
     * **HR is always the last step and cannot be removed.** Any HR - and the
     * company admin - can settle it, which is what guarantees a request can never
     * be left pending with nobody able to decide it.
     */
    approvalChain: { type: [String], default: ["TEAM_LEAD", "MANAGER", "HR"] },
    /**
     * Whether a picture of the work has to come with it (A105).
     *
     * On by default, at the owner request that introduced it. It is a setting
     * rather than a constant because it is a real imposition on everybody, every
     * day - a person with no camera to hand, or a job that produces nothing to
     * photograph, otherwise cannot record their time at all.
     */
    /**
     * Checking the face on a swipe (A108).
     *
     * Off by default, and that is deliberate: switch it on before people have
     * enrolled and nobody can swipe. Enrol first, then turn it on.
     *
     * The threshold is the distance below which two faces count as the same
     * person. It is a setting because it is a trade - lower rejects somebody who
     * grew a beard, higher accepts their brother - and 0.6 is where to start.
     */
    faceCheck: {
      enabled: { type: Boolean, default: false },
      threshold: { type: Number, default: 0.6, min: 0.1, max: 1.5 },
      /** After this many failed tries, record the swipe for review rather than refusing it. */
      maxRetries: { type: Number, default: 3, min: 1, max: 10 },
      /**
       * Enrolling has to happen at a work site (A120).
       *
       * The easiest way to enrol somebody else's face is from a sofa, and the
       * app already knows where the phone is. On by default, and it does
       * nothing at all until work sites exist - there is no point refusing
       * everybody for being outside a geofence that has not been drawn.
       *
       * It can be switched off, because a company with sites and office staff
       * who work from home would otherwise be unable to enrol half its people.
       */
      enrolAtSite: { type: Boolean, default: true },
    },
    workProof: {
      timer: { type: Boolean, default: true },
      dailyReport: { type: Boolean, default: true },
    },
    /**
     * The statutory rules a payslip is computed with (A103). These are *data*,
     * not code, because they are set by law and change: a rate written into a
     * source file is wrong from the day the budget changes, and silently.
     *
     * The defaults are the Indian ones as they stand - PF at 12% of basic capped
     * at a wage of 15,000, ESI at 0.75% for people under 21,000, and Telangana
     * professional tax of 200 a month over a gross of 20,000. Confirm them with
     * an accountant before anybody is paid from them.
     */
    payroll: {
      establishmentName: { type: String, default: null },
      address: { type: String, default: null },
      pfEnabled: { type: Boolean, default: true },
      pfEmployeeRate: { type: Number, default: 12, min: 0, max: 100 },
      pfWageCeiling: { type: Number, default: 15000, min: 0 },
      esiEnabled: { type: Boolean, default: true },
      esiEmployeeRate: { type: Number, default: 0.75, min: 0, max: 100 },
      esiWageLimit: { type: Number, default: 21000, min: 0 },
      professionalTax: { type: Number, default: 200, min: 0 },
      professionalTaxMinGross: { type: Number, default: 20000, min: 0 },
    },
    /** Job designations the admin maintains (A57), e.g. "Web Developer"; picked when adding/editing people. */
    designations: { type: [String], default: [] },
    /**
     * Departments (A152), managed from the Payroll console. A managed list for
     * the same reason designations are one: free-typed, "Marketing" and
     * "marketing" became two departments by accident.
     */
    departments: { type: [String], default: [] },
    /** Services the company sells (A69), e.g. "Meta Ads"; ticked per client. */
    services: { type: [String], default: [] },
    /** Menu items hidden per role (A71), keyed by role, values are nav hrefs. Empty = everything visible. */
    hiddenNav: {
      COMPANY_ADMIN: { type: [String], default: [] },
      HR: { type: [String], default: [] },
      MANAGER: { type: [String], default: [] },
      TEAM_LEAD: { type: [String], default: [] },
      EMPLOYEE: { type: [String], default: [] },
    },
    /**
     * Require two-factor authentication from the accounts that can read
     * everybody's salaries and change everybody's records: the admin and HR.
     * Off by default - flipping it on locks those people out of everything but
     * the setup screen until each has enrolled an authenticator app.
     */
    require2fa: { type: Boolean, default: false },
    /** The family this company belongs to (A-group), or null for a standalone one. Gates cross-company memberships; changes nothing else. */
    groupId: { type: Schema.Types.ObjectId, ref: "CompanyGroup", default: null, index: true },
    status: { type: String, enum: COMPANY_STATUSES, default: "active", index: true },
    planId: { type: Schema.Types.ObjectId, ref: "Plan", default: null },
    setupCompleted: { type: Boolean, default: false },
    suspendedAt: { type: Date, default: null },
    suspendReason: { type: String, default: null },
  },
  { timestamps: true },
);

export type CompanyDoc = InferSchemaType<typeof CompanySchema>;
export const Company = (models.Company as Model<CompanyDoc>) ?? model<CompanyDoc>("Company", CompanySchema);
