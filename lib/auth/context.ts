import { cache } from "react";
import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { Errors } from "@/lib/api/errors";
import { can, onTheClock, type Action, type Resource } from "@/lib/permissions";
import { ROLE_HOME, type Role, type SessionContext } from "@/types";

/** Memoized per request: layouts, pages and route handlers all share one session lookup. */
export const getSessionContext = cache(async (): Promise<SessionContext | null> => {
  const session = await auth();
  if (!session?.user?.userId) return null;
  const { id: _id, ...ctx } = session.user;
  void _id;
  return ctx;
});

/** For API route handlers: throws 401 in the standard error shape. */
export async function requireSession(): Promise<SessionContext> {
  const ctx = await getSessionContext();
  if (!ctx) throw Errors.unauthorized();
  return ctx;
}

export type CompanyContext = SessionContext & { companyId: string };

/** Tenant-bound context (never SUPER_ADMIN). */
export async function requireCompanySession(): Promise<CompanyContext> {
  const ctx = await requireSession();
  if (!ctx.companyId) throw Errors.forbidden("This action requires a company account");
  return ctx as CompanyContext;
}

export async function requirePermission(resource: Resource, action: Action): Promise<CompanyContext> {
  const ctx = await requireCompanySession();
  if (!can(ctx.role, resource, action)) throw Errors.forbidden();
  return ctx;
}

/**
 * For anything somebody does *to their own* attendance: a swipe (A139).
 *
 * Separate from the permission matrix because `attendance:create` cannot say
 * this on its own - the admin needs that grant to record leave and to read the
 * work sites a swipe is measured against, while not swiping themselves. The
 * permission is still checked by the caller; this is the extra question.
 */
export async function requireOnTheClock(
  ctx: CompanyContext,
  why = "Your role oversees attendance rather than recording it",
): Promise<CompanyContext> {
  if (!onTheClock(ctx.role)) throw Errors.forbidden(why);
  // A visitor from a sister company oversees here; their own clock runs at home.
  requireHome(ctx);
  return ctx;
}

/**
 * Work about *oneself* - a swipe, a timer, a daily report, a face enrolment -
 * belongs to the company that employs the person. While visiting a sister
 * company (A-group) those actions would write rows into the wrong tenant, so
 * they are refused with directions rather than recorded and regretted.
 */
export function requireHome(ctx: SessionContext, why = "You are viewing another company right now. Switch back to your own company to do this.") {
  if (ctx.visiting) throw Errors.forbidden(why);
}

/** The same question on a page: sends them home rather than showing a 403. */
export function requirePageOnTheClock(ctx: SessionContext): SessionContext {
  if (!onTheClock(ctx.role)) redirect(ROLE_HOME[ctx.role]);
  return ctx;
}

export async function requireRole(...roles: Role[]): Promise<SessionContext> {
  const ctx = await requireSession();
  if (!roles.includes(ctx.role)) throw Errors.forbidden();
  return ctx;
}

/** For server components/layouts: redirects instead of throwing. */
export async function requirePageSession(): Promise<SessionContext> {
  const ctx = await getSessionContext();
  if (!ctx) redirect("/login");
  return ctx;
}

export async function requirePageRole(...roles: Role[]): Promise<SessionContext> {
  const ctx = await requirePageSession();
  if (!roles.includes(ctx.role)) redirect(ROLE_HOME[ctx.role]);
  return ctx;
}

export async function requirePagePermission(resource: Resource, action: Action): Promise<SessionContext> {
  const ctx = await requirePageSession();
  if (!can(ctx.role, resource, action)) redirect(ROLE_HOME[ctx.role]);
  return ctx;
}
