import { route } from "@/lib/api/handler";
import { ok, parseBody } from "@/lib/api/response";
import { requireSession } from "@/lib/auth/context";
import { changePasswordSchema } from "@/lib/validation/auth";
import { changePassword } from "@/services/authService";
import { rateLimit } from "@/lib/rate-limit";

export const POST = route(async (req) => {
  const ctx = await requireSession();
  // Unlimited, this is a password oracle for whoever holds a stolen session:
  // the current password must be supplied, and wrong guesses must stay slow.
  await rateLimit(`pwchange:${ctx.userId}`, 5, 15 * 60_000);
  const input = await parseBody(req, changePasswordSchema);
  await changePassword(ctx.userId, input.currentPassword, input.newPassword, ctx.sessionId);
  return ok({ message: "Password changed. Other sessions have been signed out." });
});
