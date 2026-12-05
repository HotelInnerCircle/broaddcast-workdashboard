import { route, clientIp } from "@/lib/api/handler";
import { ok } from "@/lib/api/response";
import { requireRole } from "@/lib/auth/context";
import { revokeMembership } from "@/services/membershipService";

/** Revoke cross-company access. Takes effect on the person's very next request. */
export const DELETE = route(async (req, { params }) => {
  const ctx = await requireRole("SUPER_ADMIN");
  const { id, membershipId } = await params;
  return ok(await revokeMembership(ctx, id, membershipId, clientIp(req)));
});
