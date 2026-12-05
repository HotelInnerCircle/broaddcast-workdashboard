import { route, clientIp } from "@/lib/api/handler";
import { ok, created, parseBody } from "@/lib/api/response";
import { requireRole } from "@/lib/auth/context";
import { grantMembershipSchema } from "@/lib/validation/company";
import { listMemberships, grantMembership } from "@/services/membershipService";

/** Who from the sister companies can act in this one, and as what (A-group). */
export const GET = route(async (_req, { params }) => {
  const ctx = await requireRole("SUPER_ADMIN");
  return ok(await listMemberships(ctx, (await params).id));
});

/** Grant someone from a sister company a role here - by the email they sign in with. */
export const POST = route(async (req, { params }) => {
  const ctx = await requireRole("SUPER_ADMIN");
  const { id } = await params;
  const input = await parseBody(req, grantMembershipSchema);
  return created(await grantMembership(ctx, id, input, clientIp(req)));
});
