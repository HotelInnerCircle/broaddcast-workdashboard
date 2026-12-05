import { route } from "@/lib/api/handler";
import { created } from "@/lib/api/response";
import { requirePermission, requireHome } from "@/lib/auth/context";
import { startBreak } from "@/services/breakService";

export const POST = route(async () => {
  const ctx = await requirePermission("timer", "create");
  // A break belongs to the employer's clock, not the visited company's.
  requireHome(ctx);
  return created(await startBreak(ctx));
});
