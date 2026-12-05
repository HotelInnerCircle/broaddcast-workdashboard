import { route, clientIp } from "@/lib/api/handler";
import { ok, parseBody } from "@/lib/api/response";
import { requirePermission } from "@/lib/auth/context";
import { advanceDecisionSchema } from "@/lib/validation/payroll";
import { decideAdvance } from "@/services/advanceService";

/** Approve or turn down an advance. Money is payroll's call: the payslips grant, not the approval chain. */
export const POST = route(async (req, { params }) => {
  const ctx = await requirePermission("payslips", "update");
  const { id } = await params;
  const input = await parseBody(req, advanceDecisionSchema);
  return ok(await decideAdvance(ctx, id, input, clientIp(req)));
});
