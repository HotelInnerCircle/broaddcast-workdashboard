import { Types } from "mongoose";
import { AdvanceRequest } from "@/models/AdvanceRequest";
import { User } from "@/models/User";
import { scoped } from "@/lib/db/scoped";
import { Errors } from "@/lib/api/errors";
import { audit } from "@/lib/audit";
import { can } from "@/lib/permissions";
import { notify, notifyMany } from "@/services/notificationService";
import type { CompanyContext } from "@/lib/auth/context";

/**
 * Salary advances (A144): asked by the person, decided by payroll.
 *
 * Everything money-shaped here is audited `sensitive: true` - like salaries and
 * payslips, the figure must not reach the company-wide activity feed.
 */

export interface AdvanceRow {
  id: string;
  userId: string;
  userName: string;
  amount: number;
  reason: string | null;
  status: string;
  decisionNote: string | null;
  decidedAt: string | null;
  createdAt: string;
  /** The payroll month whose payslip recovered it; null while still outstanding. */
  settledPeriod: string | null;
}

const serialize = (r: Record<string, unknown>, name: string): AdvanceRow => ({
  id: String(r._id),
  userId: String(r.userId),
  userName: name,
  amount: r.amount as number,
  reason: (r.reason as string | null) ?? null,
  status: r.status as string,
  decisionNote: (r.decisionNote as string | null) ?? null,
  decidedAt: r.decidedAt ? new Date(r.decidedAt as string).toISOString() : null,
  createdAt: new Date(r.createdAt as string).toISOString(),
  settledPeriod: (r.settledPeriod as string | null) ?? null,
});

/** The person takes back their own ask - only while nobody has decided it. */
export async function cancelAdvance(ctx: CompanyContext, id: string, ip: string | null) {
  if (!Types.ObjectId.isValid(id)) throw Errors.notFound("Advance request");
  const mine = { _id: new Types.ObjectId(id), userId: new Types.ObjectId(ctx.userId), status: "PENDING" };
  const row = await scoped(AdvanceRequest, ctx).findOne(mine as never).lean();
  // The delete itself carries the PENDING condition, so a request approved
  // between the read and the delete stays put and the cancel reports a conflict.
  const gone = row ? await scoped(AdvanceRequest, ctx).deleteOne(mine as never) : { deletedCount: 0 };
  if (!row || gone.deletedCount === 0) throw Errors.conflict("NOT_CANCELLABLE", "This request is not yours to cancel, or it has already been decided");
  await audit({ ctx, companyId: ctx.companyId, entity: "advance", entityId: row._id, action: "advance.cancelled", summary: `${ctx.name} withdrew their salary advance request`, before: { amount: row.amount }, sensitive: true, ip });
  return { deleted: true };
}

export async function requestAdvance(ctx: CompanyContext, input: { amount: number; reason?: string | null }, ip: string | null): Promise<AdvanceRow> {
  // One open request at a time: a second one is an edit of the first in
  // disguise, and payroll should never choose between two competing figures.
  const open = await scoped(AdvanceRequest, ctx).findOne({ userId: new Types.ObjectId(ctx.userId), status: "PENDING" }).lean();
  if (open) throw Errors.conflict("ADVANCE_PENDING", "You already have an advance request waiting. Wait for that decision first.");

  const row = await scoped(AdvanceRequest, ctx).create({ userId: new Types.ObjectId(ctx.userId), amount: input.amount, reason: input.reason ?? null });
  await audit({ ctx, companyId: ctx.companyId, entity: "advance", entityId: row._id, action: "advance.requested", summary: `${ctx.name} asked for a salary advance`, after: { amount: input.amount }, sensitive: true, ip });

  // Straight to the people who can decide it: payroll holders.
  const deciders = await scoped(User, ctx).find({ archivedAt: null, status: "active", role: { $in: ["HR", "COMPANY_ADMIN"] } }).select("_id").lean();
  await notifyMany(ctx.companyId, deciders.map((d) => String(d._id)), {
    type: "ADVANCE",
    title: `${ctx.name} asked for a salary advance`,
    body: `Amount: ${input.amount.toLocaleString("en-IN")}${input.reason ? ` - "${input.reason}"` : ""}`,
    link: "/payroll/advances",
    actorId: ctx.userId,
  });
  return serialize(row.toObject() as Record<string, unknown>, ctx.name);
}

/** Own requests always; everybody's only with the payroll grant. */
export async function listAdvances(ctx: CompanyContext, q: { all?: boolean; status?: string }): Promise<AdvanceRow[]> {
  const mineOnly = !q.all || !can(ctx.role, "payslips", "view");
  const filter: Record<string, unknown> = mineOnly ? { userId: new Types.ObjectId(ctx.userId) } : {};
  if (q.status && ["PENDING", "APPROVED", "REJECTED"].includes(q.status)) filter.status = q.status;
  const rows = await scoped(AdvanceRequest, ctx).find(filter).sort({ createdAt: -1 }).limit(100).lean();
  const ids = [...new Set(rows.map((r) => String(r.userId)))];
  const people = ids.length ? await scoped(User, ctx).find({ _id: { $in: ids.map((i) => new Types.ObjectId(i)) } }).select("name").lean() : [];
  const names = new Map(people.map((p) => [String(p._id), p.name as string]));
  return rows.map((r) => serialize(r as Record<string, unknown>, names.get(String(r.userId)) ?? "Unknown"));
}

export async function decideAdvance(ctx: CompanyContext, id: string, input: { decision: "APPROVED" | "REJECTED"; note?: string | null }, ip: string | null): Promise<AdvanceRow> {
  if (!Types.ObjectId.isValid(id)) throw Errors.notFound("Advance request");
  const peek = await scoped(AdvanceRequest, ctx).findById(id).lean();
  if (!peek) throw Errors.notFound("Advance request");
  // The same self-block as salaries: whoever holds the payroll grant must not
  // be able to approve their own money.
  if (String(peek.userId) === ctx.userId) throw Errors.forbidden("You cannot decide your own advance - somebody else must do it");

  // Claimed atomically, so two deciders cannot both settle it.
  const row = await scoped(AdvanceRequest, ctx).findOneAndUpdate(
    { _id: new Types.ObjectId(id), status: "PENDING" },
    { $set: { status: input.decision, decidedBy: new Types.ObjectId(ctx.userId), decidedAt: new Date(), decisionNote: input.note ?? null } },
    { returnDocument: "after" },
  ).lean();
  if (!row) throw Errors.conflict("ALREADY_DECIDED", "This request has already been decided");

  const person = await scoped(User, ctx).findById(String(row.userId)).select("name").lean();
  await audit({ ctx, companyId: ctx.companyId, entity: "advance", entityId: row._id, action: input.decision === "APPROVED" ? "advance.approved" : "advance.rejected", summary: `${ctx.name} ${input.decision === "APPROVED" ? "approved" : "turned down"} ${person?.name ?? "someone"}'s salary advance`, after: { amount: row.amount, decision: input.decision }, sensitive: true, ip });
  await notify(ctx.companyId, {
    userId: String(row.userId),
    type: "ADVANCE",
    title: input.decision === "APPROVED" ? "Your advance was approved" : "Your advance was not approved",
    body: `${(row.amount as number).toLocaleString("en-IN")}${row.decisionNote ? ` - "${row.decisionNote}"` : ""}`,
    link: "/profile",
    actorId: ctx.userId,
  });
  const { emailDecision } = await import("@/lib/email/decision");
  emailDecision(String(row.userId), {
    headline: input.decision === "APPROVED" ? "Your salary advance was approved" : "Your salary advance was not approved",
    detail: `Your advance request of ${(row.amount as number).toLocaleString("en-IN")} was ${input.decision === "APPROVED" ? "approved" : "turned down"} by ${ctx.name}.${row.decisionNote ? ` Note: "${row.decisionNote}"` : ""}${input.decision === "APPROVED" ? " It will be deducted from your next payslip." : ""}`,
    path: "/profile",
  });
  return serialize(row as Record<string, unknown>, person?.name ?? "Unknown");
}
