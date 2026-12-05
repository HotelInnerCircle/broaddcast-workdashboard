import { route, clientIp } from "@/lib/api/handler";
import { ok } from "@/lib/api/response";
import { requireCompanySession } from "@/lib/auth/context";
import { cancelAdvance } from "@/services/advanceService";

/** Withdraw your own pending advance request. Decided ones are records and stay. */
export const DELETE = route(async (req, { params }) => {
  const ctx = await requireCompanySession();
  const { id } = await params;
  return ok(await cancelAdvance(ctx, id, clientIp(req)));
});
