import { Types } from "mongoose";
import { escapeRegex } from "@/lib/utils/regex";
import { scoped, pop } from "@/lib/db/scoped";
import { User } from "@/models/User";
import { Team } from "@/models/Team";
import { Errors } from "@/lib/api/errors";
import { audit } from "@/lib/audit";
import { assertCodeFree } from "@/services/employeeCodeService";
import { invalidateUserSessions } from "@/lib/auth/session-service";
import { paginationSchema, toSort, skipFor, meta as pageMeta } from "@/lib/api/pagination";
import { ROLE_LABEL } from "@/types";
import type { z } from "zod";
import type { CompanyContext } from "@/lib/auth/context";
import type { UpdateEmployeeInput, listEmployeesSchema } from "@/lib/validation/employees";
import { employeeScopeFilter, manageableTeamIds } from "./scope";

/**
 * A string to an ObjectId, or null if it is not one.
 *
 * Validity, not just truthiness. `new Types.ObjectId("not-an-id")` *throws* a
 * BSONError, so checking only that the value is non-empty meant the callers'
 * `oid(id) ?? new Types.ObjectId()` fallback never ran - the throw happened
 * first. `/employees/<anything-not-an-id>` answered with a server-side exception
 * instead of "not found", which is a crash reachable from the address bar.
 */
const oid = (v: string | null | undefined) => (v && Types.ObjectId.isValid(v) ? new Types.ObjectId(v) : null);
const ref = (v: unknown) => (v && typeof v === "object" && "name" in v ? { id: String((v as unknown as { _id: unknown })._id), name: (v as { name: string }).name } : null);

export function serializeEmployee(u: Record<string, unknown>) {
  return {
    id: String(u._id), name: u.name as string, email: u.email as string, role: u.role as string, roleLabel: ROLE_LABEL[u.role as keyof typeof ROLE_LABEL],
    shiftId: u.shiftId ? String(u.shiftId) : null,
    branch: (u.branch as string | null) ?? null,
    employeeCode: (u.employeeCode as string | null) ?? null,
    status: u.status as string, avatarUrl: (u.avatarUrl as string | null) ?? null, phone: (u.phone as string | null) ?? null,
    department: (u.department as string | null) ?? null, designation: (u.designation as string | null) ?? null, joiningDate: (u.joiningDate as Date | null) ?? null,
    lastActiveAt: (u.lastActiveAt as Date | null) ?? null, team: ref(u.teamId), manager: ref(u.managerId), createdAt: u.createdAt as Date,
  };
}

export async function listEmployees(ctx: CompanyContext, query: z.infer<typeof listEmployeesSchema> & z.infer<typeof paginationSchema>) {
  const scope = await employeeScopeFilter(ctx);
  const filter: Record<string, unknown> = { ...scope, archivedAt: null };
  // Escaped - see clientService: an unescaped search term is a denial of service.
  /*
   * The employee code is searchable too (A127). It is the thing people read out
   * and the thing printed on a payslip, so typing it and finding nothing made
   * the search look broken - and enrolling somebody's face in person starts by
   * typing exactly that.
   */
  if (query.q) { const q = escapeRegex(query.q); filter.$and = [...((filter.$and as unknown[]) ?? []), { $or: [{ name: { $regex: q, $options: "i" } }, { email: { $regex: q, $options: "i" } }, { employeeCode: { $regex: q, $options: "i" } }] }]; }
  if (query.role) filter.role = query.role;
  if (query.status) filter.status = query.status;
  else filter.status = { $ne: "deactivated" };
  if (query.teamId) filter.teamId = new Types.ObjectId(query.teamId);
  const dal = scoped(User, ctx);
  const [total, rows] = await Promise.all([
    dal.countDocuments(filter),
    dal.find(filter).sort(toSort(query.sort, "name")).skip(skipFor(query)).limit(query.limit).populate(pop("teamId", "name")).populate(pop("managerId", "name")).lean(),
  ]);
  return { data: rows.map((r) => serializeEmployee(r as Record<string, unknown>)), meta: pageMeta(query, total) };
}

export async function getEmployee(ctx: CompanyContext, id: string) {
  const scope = await employeeScopeFilter(ctx);
  const user = await scoped(User, ctx).findOne({ ...scope, _id: oid(id) ?? new Types.ObjectId() }).populate(pop("teamId", "name")).populate(pop("managerId", "name")).lean();
  if (!user) throw Errors.notFound("Employee");
  return serializeEmployee(user as Record<string, unknown>);
}

/** Edit / role change / deactivate (spec section 5). Role change and deactivation kill sessions (spec 3.2). */
export async function updateEmployee(ctx: CompanyContext, id: string, input: UpdateEmployeeInput, ip: string | null) {
  const scope = await employeeScopeFilter(ctx);
  const user = await scoped(User, ctx).findOne({ ...scope, _id: oid(id) ?? new Types.ObjectId(), archivedAt: null });
  if (!user) throw Errors.notFound("Employee");
  if (String(user._id) === ctx.userId && (input.role || input.status)) throw Errors.bad("SELF_EDIT", "You cannot change your own role or status");
  /*
   * Guarded by who the *target* is, not only by what is being assigned. The HR
   * check below stops HR handing out the admin role - but it said nothing about
   * the role the target already holds, so HR could demote the Company Admin to
   * employee, or deactivate them, and lock the account owner out of their own
   * tenant (deactivation kills sessions). Only an admin may change an admin or
   * an HR account.
   */
  if ((input.role || input.status) && ctx.role !== "COMPANY_ADMIN" && ["COMPANY_ADMIN", "HR"].includes(user.role)) {
    throw Errors.forbidden("Only a company admin can change an admin's or HR's role or status");
  }
  if (ctx.role === "HR" && input.role && !["MANAGER", "TEAM_LEAD", "EMPLOYEE"].includes(input.role)) {
    throw Errors.forbidden("HR cannot appoint another HR or a company admin");
  }
  if (ctx.role === "MANAGER") {
    if (input.role && !["TEAM_LEAD", "EMPLOYEE"].includes(input.role)) throw Errors.forbidden("Managers can only assign team lead or employee roles");
    if (input.status) throw Errors.forbidden("Only a company admin can deactivate employees");
    if (input.managerId !== undefined) throw Errors.forbidden("Only a company admin can reassign managers");
    if (input.teamId) {
      const allowed = await manageableTeamIds(ctx);
      if (allowed !== "all" && !allowed.some((t) => String(t) === input.teamId)) throw Errors.forbidden("You can only move people into teams you manage");
    }
  }
  if (input.teamId && !(await scoped(Team, ctx).exists({ _id: input.teamId, archivedAt: null }))) throw Errors.notFound("Team");
  if (input.managerId && !(await scoped(User, ctx).exists({ _id: input.managerId, role: { $in: ["MANAGER", "COMPANY_ADMIN"] }, status: "active" }))) throw Errors.notFound("Manager");

  const before = { name: user.name, role: user.role, status: user.status, teamId: user.teamId, managerId: user.managerId };
  const roleChanged = Boolean(input.role && input.role !== user.role);
  const deactivated = input.status === "deactivated" && user.status !== "deactivated";
  const reactivated = input.status === "active" && user.status === "deactivated";

  if (input.name !== undefined) user.name = input.name;
  if (input.role !== undefined) user.role = input.role;
  // A90: null is meaningful here - it puts the person back on the company hours.
  if (input.shiftId !== undefined) user.set("shiftId", input.shiftId ? new Types.ObjectId(input.shiftId) : null);
  if (input.branch !== undefined) user.set("branch", input.branch);
  if (input.employeeCode !== undefined) {
    const code = input.employeeCode?.trim() || null;
    // Checked against everyone else before it is written: the index would reject a clash anyway,
    // but a plain conflict message beats a duplicate-key error surfacing as a 500.
    if (code) await assertCodeFree(ctx, code, String(user._id));
    user.set("employeeCode", code);
  }
  if (input.teamId !== undefined) user.teamId = oid(input.teamId);
  if (input.managerId !== undefined) user.managerId = oid(input.managerId);
  if (input.phone !== undefined) user.phone = input.phone ?? null;
  if (input.department !== undefined) user.department = input.department ?? null;
  if (input.designation !== undefined) user.designation = input.designation ?? null;
  if (input.joiningDate !== undefined) user.joiningDate = input.joiningDate ?? null;
  if (input.status !== undefined) user.status = input.status;
  await user.save();

  if (roleChanged || deactivated) await invalidateUserSessions(user._id);
  /*
   * Leaving means leaving. Biometric data may not be kept longer than it is
   * needed (GDPR art. 9, India's DPDP), and a deactivated account cannot swipe,
   * so its enrolment has no purpose: the descriptor, the counters and the
   * photograph all go, the same way forgetFace removes them. Re-activation
   * means enrolling again, which is a camera and a minute.
   */
  if (deactivated && (user.faceEnrolledAt || user.facePhotoKey)) {
    const photoKey = (user.facePhotoKey as string | null) ?? null;
    await scoped(User, ctx).updateOne({ _id: user._id }, { $set: {
      faceDescriptor: null, faceEnrolledAt: null, faceSamples: 0,
      faceApproval: "none", facePhotoKey: null, faceApprovedBy: null, faceApprovedAt: null, faceReviewNote: null,
    } });
    if (photoKey) {
      const { storage } = await import("@/lib/storage");
      await storage().delete(photoKey).catch(() => { /* an orphan beats a failed deactivation */ });
    }
  }
  const after = { name: user.name, role: user.role, status: user.status, teamId: user.teamId, managerId: user.managerId };
  const action = deactivated ? "user.deactivated" : reactivated ? "user.reactivated" : roleChanged ? "user.role_changed" : "user.updated";
  const summary = deactivated ? `${user.name} deactivated` : reactivated ? `${user.name} reactivated` : roleChanged ? `${user.name} role changed to ${ROLE_LABEL[user.role as keyof typeof ROLE_LABEL]}` : `${user.name} updated`;
  await audit({ ctx, companyId: ctx.companyId, entity: "user", entityId: user._id, action, summary, before, after, ip });
  return serializeEmployee(user.toObject() as Record<string, unknown>);
}

/**
 * HR (or the admin) sets somebody's password (A149) - for the person who
 * arrives without email, forgets theirs at the gate, or never finished the
 * invite. Setting a password IS taking over the account, so the guards are
 * the strictest on this file: never your own (that is Settings → Profile,
 * with the old password as proof), and only a company admin may set an
 * admin's or another HR's - otherwise any HR could walk into any HR's or the
 * owner's account. Every other session the person had is signed out, and the
 * event is audited as sensitive.
 */
export async function setEmployeePassword(ctx: CompanyContext, id: string, password: string, ip: string | null) {
  const user = await scoped(User, ctx).findById(id).select("+passwordHash name email role status archivedAt");
  if (!user || user.archivedAt) throw Errors.notFound("Employee");
  if (String(user._id) === ctx.userId) throw Errors.bad("SELF_EDIT", "Change your own password under Settings → Profile");
  if (ctx.role !== "COMPANY_ADMIN" && ["COMPANY_ADMIN", "HR"].includes(user.role)) {
    throw Errors.forbidden("Only a company admin can set an admin's or HR's password");
  }

  const { hashPassword } = await import("@/lib/auth/password");
  user.passwordHash = await hashPassword(password);
  // Someone who never accepted their invite can now simply be handed a password.
  const activated = user.status === "invited";
  if (activated) user.status = "active";
  await user.save();
  await invalidateUserSessions(user._id);

  await audit({
    ctx, companyId: ctx.companyId, entity: "user", entityId: user._id,
    action: "user.password_set",
    summary: `${ctx.name} set a new password for ${user.name}`,
    after: { activated }, sensitive: true, ip,
  });

  // The person must hear about it from us, not from being logged out: if it
  // was not HR helping them, this mail is how they catch it.
  const { sendMail } = await import("@/lib/email");
  const { decisionEmail } = await import("@/lib/email/templates");
  const { env } = await import("@/lib/env");
  void sendMail({
    to: user.email,
    ...decisionEmail({
      name: user.name,
      headline: "Your password was changed",
      detail: `${ctx.name} set a new password for your account${activated ? " and activated it" : ""}. You have been signed out everywhere. If you did not ask for this, contact your company admin immediately.`,
      link: `${env.APP_URL}/login`,
    }),
  }).catch((err) => console.error("[email] password-set notice failed:", err));

  return { id: String(user._id), activated };
}

/** Employee details (spec 12.4): profile, hours, task/project/client stats, current timer, activity timeline. */
export async function employeeDetail(ctx: CompanyContext, id: string) {
  const profile = await getEmployee(ctx, id);
  const [{ hoursSummary }, { Task }, { Project }, { TimeEntry }, { Break }, { AuditLog }, { elapsedSeconds, TIMER_POPULATE }, { Attendance }] = await Promise.all([
    import("./timesheetService"), import("@/models/Task"), import("@/models/Project"), import("@/models/TimeEntry"), import("@/models/Break"), import("@/models/AuditLog"), import("./timerService"), import("@/models/Attendance"),
  ]);
  const uid = new Types.ObjectId(profile.id);
  const [hours, taskAgg, projects, active, openBreak, activity, attendance] = await Promise.all([
    hoursSummary(ctx, profile.id),
    scoped(Task, ctx).aggregate<{ _id: string; n: number }>([{ $match: { assignedTo: uid, archivedAt: null } }, { $group: { _id: "$status", n: { $sum: 1 } } }]),
    scoped(Project, ctx).find({ memberIds: uid, archivedAt: null }).select("name clientId status").populate(pop("clientId", "name")).lean(),
    scoped(TimeEntry, ctx).findOne({ userId: uid, status: { $in: ["RUNNING", "PAUSED"] } }).populate(TIMER_POPULATE).lean(),
    scoped(Break, ctx).findOne({ userId: uid, end: null }).lean(),
    AuditLog.find({ companyId: new Types.ObjectId(ctx.companyId), $or: [{ actorId: uid }, { entity: "user", entityId: profile.id }] }).sort({ createdAt: -1 }).limit(30).lean(),
    scoped(Attendance, ctx).find({ userId: uid }).sort({ date: -1 }).limit(7).lean(),
  ]);
  const byStatus = Object.fromEntries(taskAgg.map((t) => [t._id, t.n]));
  const completed = byStatus.Completed ?? 0;
  const total = taskAgg.reduce((s, t) => s + t.n, 0);
  const name = (v: unknown) => (v && typeof v === "object" && ("name" in v || "title" in v) ? ((v as { name?: string; title?: string }).name ?? (v as { title?: string }).title ?? null) : null);
  const clients = new Set(projects.map((p) => name(p.clientId)).filter(Boolean));
  const now = new Date();
  return {
    profile,
    hours,
    stats: { tasksCompleted: completed, tasksPending: total - completed - (byStatus.Cancelled ?? 0), projects: projects.length, clients: clients.size },
    projects: projects.map((p) => ({ id: String(p._id), name: p.name, client: name(p.clientId), status: p.status })),
    current: active ? { entryId: String(active._id), status: active.status, client: name(active.clientId), project: name(active.projectId), task: name(active.taskId), taskId: active.taskId && typeof active.taskId === "object" ? String((active.taskId as { _id: unknown })._id) : null, elapsedSeconds: elapsedSeconds(active.segments as never, now), since: (active.segments as { start: Date }[])[0]?.start ?? null } : null,
    onBreakSince: openBreak?.start ?? null,
    activity: activity.map((a) => ({ id: String(a._id), action: a.action, summary: a.summary ?? null, actorName: a.actorName ?? null, createdAt: a.createdAt })),
    attendance: attendance.map((a) => ({ id: String(a._id), date: a.date, status: a.status, clockIn: a.clockIn ?? null, clockOut: a.clockOut ?? null, workSeconds: a.workSeconds, autoClosed: Boolean(a.flags?.autoClosed) })),
  };
}
