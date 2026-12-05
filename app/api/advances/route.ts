import { route, clientIp } from "@/lib/api/handler";
import { ok, created, parseBody } from "@/lib/api/response";
import { requireCompanySession, requireOnTheClock, requireHome } from "@/lib/auth/context";
import { rateLimit } from "@/lib/rate-limit";
import { advanceCreateSchema } from "@/lib/validation/payroll";
import { requestAdvance, listAdvances } from "@/services/advanceService";

/** Own advance requests; ?all=true lists everybody's for payroll holders. */
export const GET = route(async (req) => {
  const ctx = await requireCompanySession();
  const url = new URL(req.url);
  return ok(await listAdvances(ctx, { all: url.searchParams.get("all") === "true", status: url.searchParams.get("status") ?? undefined }));
});

/** Ask for a salary advance (A144). Staff only - and only in one's own company. */
export const POST = route(async (req) => {
  const ctx = await requireOnTheClock(await requireCompanySession(), "Your role is not paid through this payroll");
  // An advance is money from the employer: never requestable while visiting a sister company.
  requireHome(ctx);
  await rateLimit(`advance:${ctx.userId}`, 5, 60 * 60_000);
  const input = await parseBody(req, advanceCreateSchema);
  return created(await requestAdvance(ctx, input, clientIp(req)));
});
