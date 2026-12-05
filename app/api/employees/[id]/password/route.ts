import { route, clientIp } from "@/lib/api/handler";
import { ok, parseBody } from "@/lib/api/response";
import { requirePermission } from "@/lib/auth/context";
import { rateLimit } from "@/lib/rate-limit";
import { setPasswordSchema } from "@/lib/validation/employees";
import { setEmployeePassword } from "@/services/employeeService";

/**
 * HR or the admin sets somebody's password (A149). The role guards - never
 * your own, only an admin touches an admin's or HR's - live in the service.
 * Rate limited per caller: handing out passwords one by one is help, a loop
 * of them is an incident.
 */
export const PUT = route(async (req, { params }) => {
  const ctx = await requirePermission("employees", "update");
  await rateLimit(`setpw:${ctx.userId}`, 10, 15 * 60_000);
  const { id } = await params;
  const { password } = await parseBody(req, setPasswordSchema);
  return ok(await setEmployeePassword(ctx, id, password, clientIp(req)));
});
