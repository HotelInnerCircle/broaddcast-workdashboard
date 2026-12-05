import { route } from "@/lib/api/handler";
import { ok, parseBody } from "@/lib/api/response";
import { requireSession } from "@/lib/auth/context";
import { rateLimit } from "@/lib/rate-limit";
import { totpSetupSchema, totpEnableSchema, totpDisableSchema } from "@/lib/validation/auth";
import { startTotpSetup, enableTotp, disableTotp } from "@/services/authService";

/**
 * Two-factor authentication, personal and self-service.
 *
 * POST proves the password and hands back a fresh secret; PATCH proves the
 * authenticator actually has it (a working code) and only then turns 2FA on;
 * DELETE proves the password and turns it off. Every verb is throttled on one
 * shared key: each is an oracle for something - the password on POST and
 * DELETE, the code space on PATCH.
 */
export const POST = route(async (req) => {
  const ctx = await requireSession();
  await rateLimit(`totp:${ctx.userId}`, 10, 15 * 60_000);
  const { password } = await parseBody(req, totpSetupSchema);
  const setup = await startTotpSetup(ctx.userId, password);
  return ok(setup);
});

export const PATCH = route(async (req) => {
  const ctx = await requireSession();
  await rateLimit(`totp:${ctx.userId}`, 10, 15 * 60_000);
  const { code } = await parseBody(req, totpEnableSchema);
  await enableTotp(ctx.userId, code.trim());
  return ok({ message: "Two-factor authentication is on." });
});

export const DELETE = route(async (req) => {
  const ctx = await requireSession();
  await rateLimit(`totp:${ctx.userId}`, 10, 15 * 60_000);
  const { password } = await parseBody(req, totpDisableSchema);
  await disableTotp(ctx.userId, password);
  return ok({ message: "Two-factor authentication is off." });
});
