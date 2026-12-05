import { Types } from "mongoose";
import { ensureEmployeeCode } from "@/services/employeeCodeService";
import { Session } from "@/models/Session";
import { User } from "@/models/User";
import { Company } from "@/models/Company";
import { generateToken, hashToken } from "@/lib/utils/tokens";
import { describeDevice } from "@/lib/auth/device";
import type { Role, SessionContext } from "@/types";

export const SESSION_MAX_AGE_SEC = 60 * 60 * 24 * 30; // 30 days
/*
 * The hard ceiling on any one sign-in. The 30 days above slide forward on
 * every request, which on its own meant a session used daily never expired -
 * a stolen cookie for an HR account stayed valid for as long as it was used.
 * Ninety days from creation, the device signs in again whatever it has been doing.
 */
const SESSION_ABSOLUTE_MAX_AGE_MS = 90 * 24 * 60 * 60 * 1000;
const TOUCH_INTERVAL_MS = 5 * 60 * 1000;

/** Why a session ended, for telling the device that lost it. */
export const REVOKED_ELSEWHERE = "signed_in_elsewhere";

/**
 * Start a session, and - on a phone - end whatever phone session came before it.
 *
 * One person, one phone at a time (A101). The newest sign-in wins: the older
 * phone is marked revoked and is signed out on its very next request, because
 * every request resolves the session row. Desktops and browser tabs are left
 * alone, so HR can have the desktop app open while their phone is in their
 * pocket - the thing being prevented is one login being passed around so
 * somebody else can swipe attendance.
 *
 * Revoking rather than deleting is deliberate: the row is what lets the old
 * device be told it was signed out elsewhere instead of being dropped at a login
 * screen with no explanation. The TTL index clears these rows out in time.
 */
export async function createSession(userId: string, companyId: string | null, meta: { userAgent?: string | null; ip?: string | null } = {}) {
  const token = generateToken(32);
  const device = describeDevice(meta.userAgent);
  const uid = new Types.ObjectId(userId);

  if (device.kind === "mobile") {
    await Session.updateMany(
      { userId: uid, deviceKind: "mobile", revokedAt: null },
      { $set: { revokedAt: new Date(), revokedReason: REVOKED_ELSEWHERE } },
    );
  }

  /*
   * Only the SHA-256 of the token is stored, exactly as reset and invite
   * tokens already are. The plaintext lived in the database before, so anyone
   * who could read a backup or a replica could lift every live session -
   * including the super admin's - and use them as cookies.
   */
  await Session.create({
    token: hashToken(token),
    userId: uid,
    companyId: companyId ? new Types.ObjectId(companyId) : null,
    expiresAt: new Date(Date.now() + SESSION_MAX_AGE_SEC * 1000),
    userAgent: meta.userAgent ?? null,
    ip: meta.ip ?? null,
    deviceKind: device.kind,
    deviceLabel: device.label,
  });
  return token;
}

/**
 * Why a token stopped working, for the login screen to explain.
 *
 * Deliberately says nothing about who or where: this is read with an expired
 * cookie and no session, so it must not become a way to ask questions about
 * somebody else's account.
 */
export async function revokedInfo(token: string | null | undefined): Promise<{ reason: string; deviceLabel: string | null; at: Date } | null> {
  if (!token) return null;
  const s = await Session.findOne({ token: hashToken(token), revokedAt: { $ne: null } }).select("revokedAt revokedReason deviceLabel").lean();
  if (!s?.revokedAt) return null;
  return { reason: s.revokedReason ?? "revoked", deviceLabel: s.deviceLabel ?? null, at: s.revokedAt };
}

/** Every live session for a person, newest first - for "where am I signed in?". */
export async function listUserSessions(userId: string | Types.ObjectId) {
  const rows = await Session.find({ userId: new Types.ObjectId(String(userId)), revokedAt: null, expiresAt: { $gt: new Date() } })
    .sort({ lastSeenAt: -1 }).select("deviceKind deviceLabel lastSeenAt ip createdAt").lean();
  return rows.map((r) => ({
    id: String(r._id),
    deviceKind: r.deviceKind as string,
    deviceLabel: r.deviceLabel ?? "An unknown device",
    lastSeenAt: r.lastSeenAt?.toISOString() ?? null,
    signedInAt: (r as unknown as { createdAt?: Date }).createdAt?.toISOString() ?? null,
  }));
}

/**
 * Resolve a cookie token to a full context. Returns null when the session is missing/expired,
 * the user is not active, or the company is suspended - so revocation is immediate (spec 3.2).
 */
export async function resolveSession(token: string | null | undefined): Promise<SessionContext | null> {
  if (!token) return null;
  const session = await Session.findOne({ token: hashToken(token) }).lean();
  if (!session || session.expiresAt.getTime() < Date.now()) return null;
  // The absolute ceiling: however actively used, a sign-in ends eventually.
  const createdAt = (session as { createdAt?: Date }).createdAt?.getTime();
  if (createdAt && Date.now() - createdAt > SESSION_ABSOLUTE_MAX_AGE_MS) return null;
  // Signed in somewhere else since: the row is kept so the login screen can say
  // so, but it stops authorising anything from this moment on.
  if (session.revokedAt) return null;

  /*
   * The person and their company are fetched together (A122).
   *
   * They used to be fetched one after the other, which made three round trips
   * to the database - session, then user, then company - before a request had
   * done any of its own work. At roughly 33 ms each that was about a tenth of a
   * second added to every API call and every page in the app, spent entirely on
   * working out who was asking.
   *
   * They do not actually depend on each other: the session already carries a
   * copy of companyId, denormalised so that suspending a company can clear its
   * sessions in one query. That copy is what makes the two parallel.
   */
  const [user, sessionCompany] = await Promise.all([
    User.findById(session.userId).lean(),
    session.companyId ? Company.findById(session.companyId).lean() : Promise.resolve(null),
  ]);
  if (!user || user.status !== "active" || user.archivedAt) return null;

  /*
   * Acting across the group (A-group). A session may have been switched into a
   * sister company; that only counts while a CompanyMembership row still backs
   * it, checked here on every request so a revoked grant stops working
   * mid-session, not at the next sign-in. While visiting, the membership's
   * role replaces the person's own - HR at home can be plain HR in the sister
   * company too, but whatever the grant says is what they are there.
   */
  let role = user.role as Role;
  let actingCompanyId = user.companyId ? String(user.companyId) : null;
  let visiting = false;
  if (user.role !== "SUPER_ADMIN" && session.activeCompanyId && String(session.activeCompanyId) !== String(user.companyId)) {
    const { CompanyMembership } = await import("@/models/CompanyMembership");
    const m = await CompanyMembership.findOne({ userId: user._id, companyId: session.activeCompanyId }).lean();
    if (m) {
      // Their employer must still be alive: a suspended company's HR does not
      // keep the keys to its sisters.
      const home = user.companyId ? await Company.findById(user.companyId).select("status").lean() : null;
      if (!home || home.status !== "active") return null;
      role = m.role as Role;
      actingCompanyId = String(session.activeCompanyId);
      visiting = true;
    } else {
      // The grant is gone: quietly put the session back home.
      void Session.updateOne({ _id: session._id }, { $set: { activeCompanyId: null, companyId: user.companyId ?? null } }).catch(() => {});
    }
  }

  let company: SessionContext["company"] = null;
  if (user.role !== "SUPER_ADMIN") {
    if (!actingCompanyId) return null;
    /*
     * The copy is trusted only when it still agrees with where this session is
     * acting. Somebody moved between companies since they signed in would
     * otherwise keep being served their old one - rare, and far too serious to
     * accept for 33 ms.
     */
    const c = sessionCompany && String(sessionCompany._id) === actingCompanyId
      ? sessionCompany
      : await Company.findById(actingCompanyId).lean();
    if (!c || c.status !== "active") return null;
    company = {
      id: String(c._id), name: c.name, logoUrl: c.logoUrl ?? null, timezone: c.timezone,
      currency: c.currency, setupCompleted: c.setupCompleted,
      // So a screen can mark the picture required before the server refuses it.
      workProof: {
        timer: (c.workProof as { timer?: boolean } | undefined)?.timer !== false,
        dailyReport: (c.workProof as { dailyReport?: boolean } | undefined)?.dailyReport !== false,
      },
      faceCheck: { enabled: (c.faceCheck as { enabled?: boolean } | undefined)?.enabled === true },
      hiddenNav: ((c.hiddenNav as Record<string, string[]> | undefined)?.[role] ?? []),
    };
  }

  /*
   * A code, if this account somehow has none (A111). Accounts made before codes
   * existed - including the company's own founding admin - had nothing to show
   * on the home screen and printed "-" on their payslip. Minting it here means
   * an existing company repairs itself the next time somebody opens the app,
   * rather than waiting for an administrator to remember a button.
   *
   * Costs a field check for everybody who already has one, which is everybody
   * after the first time.
   */
  const employeeCode = await ensureEmployeeCode(
    String(user._id),
    user.companyId ? String(user.companyId) : null,
    user.employeeCode as string | null,
  );

  const lastSeen = session.lastSeenAt?.getTime() ?? 0;
  if (Date.now() - lastSeen > TOUCH_INTERVAL_MS) {
    const now = new Date();
    // The slide never pushes past the absolute ceiling.
    const slid = now.getTime() + SESSION_MAX_AGE_SEC * 1000;
    const ceiling = createdAt ? createdAt + SESSION_ABSOLUTE_MAX_AGE_MS : slid;
    void Session.updateOne(
      { _id: session._id },
      { $set: { lastSeenAt: now, expiresAt: new Date(Math.min(slid, ceiling)) } },
    ).catch(() => {});
    void User.updateOne({ _id: user._id }, { $set: { lastActiveAt: now } }).catch(() => {});
  }

  return {
    sessionId: String(session._id),
    userId: String(user._id),
    companyId: actingCompanyId,
    role,
    name: user.name,
    email: user.email,
    avatarUrl: user.avatarUrl ?? null,
    employeeCode,
    // Team and manager are home-company references; in a sister company they
    // would point at documents that do not exist there, so they travel as null.
    teamId: visiting ? null : user.teamId ? String(user.teamId) : null,
    managerId: visiting ? null : user.managerId ? String(user.managerId) : null,
    visiting,
    company,
  };
}

/**
 * Point this session at another company of the group, or back home (null).
 * The caller must already hold a membership; this re-checks it and that the
 * target is alive, then moves the denormalised companyId with it so a
 * suspension of the *visited* company still signs the visitor out in one query.
 */
export async function switchSessionCompany(sessionId: string, userId: string, homeCompanyId: string | null, target: string | null): Promise<void> {
  if (!target || target === homeCompanyId) {
    await Session.updateOne({ _id: new Types.ObjectId(sessionId) }, { $set: { activeCompanyId: null, companyId: homeCompanyId ? new Types.ObjectId(homeCompanyId) : null } });
    return;
  }
  const { CompanyMembership } = await import("@/models/CompanyMembership");
  const [m, c] = await Promise.all([
    CompanyMembership.findOne({ userId: new Types.ObjectId(userId), companyId: new Types.ObjectId(target) }).lean(),
    Company.findById(target).select("status").lean(),
  ]);
  if (!m) throw new Error("NO_MEMBERSHIP");
  if (!c || c.status !== "active") throw new Error("COMPANY_INACTIVE");
  await Session.updateOne(
    { _id: new Types.ObjectId(sessionId) },
    { $set: { activeCompanyId: new Types.ObjectId(target), companyId: new Types.ObjectId(target) } },
  );
}

export async function deleteSession(token: string) {
  await Session.deleteOne({ token: hashToken(token) });
}

/** Called on role change, deactivation, password reset (spec 3.2). */
export async function invalidateUserSessions(userId: string | Types.ObjectId, exceptSessionId?: string) {
  const filter: Record<string, unknown> = { userId: new Types.ObjectId(String(userId)) };
  if (exceptSessionId) filter._id = { $ne: new Types.ObjectId(exceptSessionId) };
  await Session.deleteMany(filter);
}

/** Called on company suspension: every user of the company is signed out at once. */
export async function invalidateCompanySessions(companyId: string | Types.ObjectId) {
  await Session.deleteMany({ companyId: new Types.ObjectId(String(companyId)) });
}
