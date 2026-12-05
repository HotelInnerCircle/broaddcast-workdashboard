import { route, clientIp } from "@/lib/api/handler";
import { ok, parseBody } from "@/lib/api/response";
import { requirePermission } from "@/lib/auth/context";
import { Company } from "@/models/Company";
import { setDepartmentsSchema } from "@/lib/validation/company";
import { setDepartments } from "@/services/companyService";

/** Departments for pickers (A152); anyone who can see employees may read them. */
export const GET = route(async () => {
  const ctx = await requirePermission("employees", "view");
  const c = await Company.findById(ctx.companyId).select("departments").lean();
  return ok({ departments: c?.departments ?? [] });
});

/**
 * Managing the list is HR's and the admin's - the people who run the Payroll
 * console - so it rides the payroll grant. Not company settings (the admin's
 * alone, and HR must tend this), and not the employees grant (managers hold
 * that, and a manager renaming departments is not a feature).
 */
export const PUT = route(async (req) => {
  const ctx = await requirePermission("payslips", "update");
  const { departments } = await parseBody(req, setDepartmentsSchema);
  return ok(await setDepartments(ctx, departments, clientIp(req)));
});
