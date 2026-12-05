import { Types } from "mongoose";
import { Company } from "@/models/Company";
import { CompanyGroup } from "@/models/CompanyGroup";
import { CompanyMembership, MEMBERSHIP_ROLES } from "@/models/CompanyMembership";
import { User } from "@/models/User";
import { Errors } from "@/lib/api/errors";
import { audit } from "@/lib/audit";
import { switchSessionCompany } from "@/lib/auth/session-service";
import { slugify } from "@/lib/utils/tokens";
import type { SessionContext } from "@/types";

/**
 * Company groups and cross-company people (A-group).
 *
 * The shape this serves: one owner, several sister companies, and a small HR
 * team spread across them - one HR covering three small companies, a head HR
 * overseeing all of them. A membership is a role in a sister company; the
 * person keeps one login, one employment, one home, and switches.
 */

export type MembershipRole = (typeof MEMBERSHIP_ROLES)[number];

/* ------------------------------------------------------------------ */
/* The person's own view: where can I act, and where am I now?         */
/* ------------------------------------------------------------------ */

export async function myCompanies(ctx: SessionContext & { companyId: string }) {
  const memberships = await CompanyMembership.find({ userId: new Types.ObjectId(ctx.userId) }).lean();
  const ids = memberships.map((m) => m.companyId);
  const companies = ids.length ? await Company.find({ _id: { $in: ids }, status: "active" }).select("name logoUrl").lean() : [];
  const byId = new Map(companies.map((c) => [String(c._id), c]));

  // ctx.companyId is where the session is acting; the home company comes from
  // the user row, which is the one place employment lives.
  const me = await User.findById(new Types.ObjectId(ctx.userId)).select("companyId").lean();
  const homeId = me?.companyId ? String(me.companyId) : ctx.companyId;
  const home = await Company.findById(homeId).select("name logoUrl").lean();

  return [
    { id: homeId, name: home?.name ?? "My company", logoUrl: home?.logoUrl ?? null, role: ctx.visiting ? null : ctx.role, home: true, active: ctx.companyId === homeId },
    ...memberships
      .filter((m) => byId.has(String(m.companyId)))
      .map((m) => {
        const c = byId.get(String(m.companyId))!;
        return { id: String(c._id), name: c.name, logoUrl: c.logoUrl ?? null, role: m.role, home: false, active: ctx.companyId === String(c._id) };
      }),
  ];
}

export async function switchCompany(ctx: SessionContext & { companyId: string }, target: string | null) {
  if (target && !Types.ObjectId.isValid(target)) throw Errors.notFound("Company");
  const me = await User.findById(new Types.ObjectId(ctx.userId)).select("companyId").lean();
  const homeId = me?.companyId ? String(me.companyId) : null;
  try {
    await switchSessionCompany(ctx.sessionId, ctx.userId, homeId, target);
  } catch (err) {
    if ((err as Error).message === "NO_MEMBERSHIP") throw Errors.forbidden("You do not have access to that company");
    if ((err as Error).message === "COMPANY_INACTIVE") throw Errors.forbidden("That company is not active");
    throw err;
  }
  return { active: target && target !== homeId ? target : homeId };
}

/**
 * Every company this person oversees, each answered with its two morning
 * questions - who is in, and what is waiting on me - without switching four
 * times to find out (A-group). Built by running the same dashboard queries the
 * single-company screens use, under the role the person holds *there*, so the
 * numbers here and the numbers after switching can never disagree.
 */
export async function groupOverview(ctx: SessionContext & { companyId: string }) {
  const list = await myCompanies(ctx);
  if (list.length < 2) throw Errors.forbidden("Your account is in one company only");
  const { todayAtAGlance, decisionsWaiting } = await import("./dashboardService");
  const me = await User.findById(new Types.ObjectId(ctx.userId)).select("role").lean();

  const out = [];
  // One company at a time: each entry runs a handful of queries already.
  for (const c of list) {
    const role = (c.home ? (me?.role ?? ctx.role) : c.role) as SessionContext["role"];
    const sub = { ...ctx, companyId: c.id, role, teamId: null, managerId: null, visiting: !c.home };
    const [today, waiting] = await Promise.all([todayAtAGlance(sub), decisionsWaiting(sub)]);
    out.push({ id: c.id, name: c.name, logoUrl: c.logoUrl, home: c.home, active: c.active, role, today, waiting });
  }
  return out;
}

/* ------------------------------------------------------------------ */
/* Super admin: groups, and who crosses which border                   */
/* ------------------------------------------------------------------ */

export async function listGroups(ctx: SessionContext) {
  void ctx;
  const [groups, companies] = await Promise.all([
    CompanyGroup.find().sort({ name: 1 }).lean(),
    Company.find({ groupId: { $ne: null } }).select("name groupId").lean(),
  ]);
  return groups.map((g) => ({
    id: String(g._id),
    name: g.name,
    companies: companies.filter((c) => String(c.groupId) === String(g._id)).map((c) => ({ id: String(c._id), name: c.name })),
  }));
}

export async function createGroup(ctx: SessionContext, name: string, ip: string | null) {
  const base = slugify(name) || "group";
  let slug = base;
  for (let n = 2; await CompanyGroup.exists({ slug }); n++) slug = `${base}-${n}`;
  const group = await CompanyGroup.create({ name, slug });
  await audit({ ctx, companyId: null, entity: "companyGroup", entityId: group._id, action: "group.created", summary: `${ctx.name} created the company group "${name}"`, crossTenant: true, ip });
  return { id: String(group._id), name: group.name, companies: [] as { id: string; name: string }[] };
}

export async function setCompanyGroup(ctx: SessionContext, companyId: string, groupId: string | null, ip: string | null) {
  const company = Types.ObjectId.isValid(companyId) ? await Company.findById(companyId).select("name groupId") : null;
  if (!company) throw Errors.notFound("Company");
  const group = groupId ? (Types.ObjectId.isValid(groupId) ? await CompanyGroup.findById(groupId).lean() : null) : null;
  if (groupId && !group) throw Errors.notFound("Group");

  /*
   * Leaving a group severs its cross-company access both ways: grants into this
   * company from the old group, and this company's people's grants outward.
   * Memberships are group-scoped by construction, so they cannot outlive it.
   */
  if (company.groupId && String(company.groupId) !== String(groupId ?? "")) {
    const userIds = (await User.find({ companyId: company._id }).select("_id").lean()).map((u) => u._id);
    await Promise.all([
      CompanyMembership.deleteMany({ companyId: company._id }),
      CompanyMembership.deleteMany({ userId: { $in: userIds } }),
    ]);
  }
  const before = { groupId: company.groupId ? String(company.groupId) : null };
  company.groupId = group ? group._id : null;
  await company.save();
  await audit({ ctx, companyId: company._id, entity: "company", entityId: company._id, action: "company.group_changed", summary: group ? `${ctx.name} put "${company.name}" into the group "${group.name}"` : `${ctx.name} removed "${company.name}" from its group`, before, after: { groupId: group ? String(group._id) : null }, crossTenant: true, ip });
  return { id: String(company._id), groupId: group ? String(group._id) : null };
}

export async function listMemberships(ctx: SessionContext, companyId: string) {
  void ctx;
  if (!Types.ObjectId.isValid(companyId)) throw Errors.notFound("Company");
  const rows = await CompanyMembership.find({ companyId: new Types.ObjectId(companyId) }).sort({ createdAt: 1 }).lean();
  const users = rows.length ? await User.find({ _id: { $in: rows.map((r) => r.userId) } }).select("name email companyId").lean() : [];
  const byId = new Map(users.map((u) => [String(u._id), u]));
  const homes = users.length ? await Company.find({ _id: { $in: users.map((u) => u.companyId).filter(Boolean) } }).select("name").lean() : [];
  const homeById = new Map(homes.map((h) => [String(h._id), h.name]));
  return rows.map((r) => {
    const u = byId.get(String(r.userId));
    return {
      id: String(r._id),
      userId: String(r.userId),
      name: u?.name ?? "(deleted account)",
      email: u?.email ?? null,
      homeCompany: u?.companyId ? (homeById.get(String(u.companyId)) ?? null) : null,
      role: r.role,
    };
  });
}

/**
 * Give somebody from a sister company a role here. The borders it refuses to
 * cross are the point: no grant into a company outside the person's group, no
 * grant to someone whose company has no group, never the person's own company
 * (they already work there), and only the oversight roles.
 */
export async function grantMembership(ctx: SessionContext, companyId: string, input: { email: string; role: MembershipRole }, ip: string | null) {
  const company = Types.ObjectId.isValid(companyId) ? await Company.findById(companyId).select("name groupId status").lean() : null;
  if (!company) throw Errors.notFound("Company");
  if (!company.groupId) throw Errors.bad("NOT_IN_GROUP", "Put this company into a group first - cross-company access only exists inside one");

  const user = await User.findOne({ email: input.email.toLowerCase(), archivedAt: null, status: "active" }).select("name email role companyId").lean();
  if (!user || !user.companyId) throw Errors.notFound("Account");
  if (String(user.companyId) === String(company._id)) throw Errors.bad("ALREADY_HOME", `${user.name} already works in this company`);

  const homeCompany = await Company.findById(user.companyId).select("name groupId").lean();
  if (!homeCompany?.groupId || String(homeCompany.groupId) !== String(company.groupId)) {
    throw Errors.bad("DIFFERENT_GROUP", "That person's company is not in this company's group");
  }

  const existing = await CompanyMembership.findOneAndUpdate(
    { userId: user._id, companyId: company._id },
    { $set: { role: input.role }, $setOnInsert: { grantedBy: new Types.ObjectId(ctx.userId) } },
    { upsert: true, returnDocument: "after" },
  ).lean();
  await audit({ ctx, companyId: company._id, entity: "companyMembership", entityId: existing?._id, action: "membership.granted", summary: `${ctx.name} gave ${user.name} (${homeCompany.name}) the ${input.role} role in "${company.name}"`, after: { userId: String(user._id), role: input.role }, crossTenant: true, ip });
  return { id: String(existing?._id), userId: String(user._id), name: user.name, email: user.email, homeCompany: homeCompany.name, role: input.role };
}

export async function revokeMembership(ctx: SessionContext, companyId: string, membershipId: string, ip: string | null) {
  if (!Types.ObjectId.isValid(companyId) || !Types.ObjectId.isValid(membershipId)) throw Errors.notFound("Membership");
  const row = await CompanyMembership.findOneAndDelete({ _id: new Types.ObjectId(membershipId), companyId: new Types.ObjectId(companyId) }).lean();
  if (!row) throw Errors.notFound("Membership");
  // Sessions acting on this grant fall back home on their very next request:
  // resolveSession re-checks the membership every time, so nothing to revoke here.
  const user = await User.findById(row.userId).select("name").lean();
  await audit({ ctx, companyId: new Types.ObjectId(companyId), entity: "companyMembership", entityId: row._id, action: "membership.revoked", summary: `${ctx.name} removed ${user?.name ?? "an account"}'s cross-company access`, before: { userId: String(row.userId), role: row.role }, crossTenant: true, ip });
  return { id: membershipId };
}
