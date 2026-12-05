import { route, clientIp } from "@/lib/api/handler";
import { ok, created, parseBody } from "@/lib/api/response";
import { requireRole } from "@/lib/auth/context";
import { createGroupSchema } from "@/lib/validation/company";
import { listGroups, createGroup } from "@/services/membershipService";

/** Company groups (A-group): list them with their member companies. */
export const GET = route(async () => {
  const ctx = await requireRole("SUPER_ADMIN");
  return ok(await listGroups(ctx));
});

export const POST = route(async (req) => {
  const ctx = await requireRole("SUPER_ADMIN");
  const { name } = await parseBody(req, createGroupSchema);
  return created(await createGroup(ctx, name, clientIp(req)));
});
