import { route } from "@/lib/api/handler";
import { ok, parseBody } from "@/lib/api/response";
import { requireCompanySession } from "@/lib/auth/context";
import { switchCompanySchema } from "@/lib/validation/company";
import { myCompanies, switchCompany } from "@/services/membershipService";

/** The companies this person can act in (home first), and which one they are in now. */
export const GET = route(async () => {
  const ctx = await requireCompanySession();
  return ok(await myCompanies(ctx));
});

/** Switch this session into a sister company (or back home with companyId: null). */
export const POST = route(async (req) => {
  const ctx = await requireCompanySession();
  const { companyId } = await parseBody(req, switchCompanySchema);
  return ok(await switchCompany(ctx, companyId));
});
