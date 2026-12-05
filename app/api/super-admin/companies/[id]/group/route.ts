import { route, clientIp } from "@/lib/api/handler";
import { ok, parseBody } from "@/lib/api/response";
import { requireRole } from "@/lib/auth/context";
import { setGroupSchema } from "@/lib/validation/company";
import { setCompanyGroup } from "@/services/membershipService";

/** Put a company into a group, or take it out (groupId: null). Leaving severs its cross-company access both ways. */
export const PUT = route(async (req, { params }) => {
  const ctx = await requireRole("SUPER_ADMIN");
  const { id } = await params;
  const { groupId } = await parseBody(req, setGroupSchema);
  return ok(await setCompanyGroup(ctx, id, groupId, clientIp(req)));
});
