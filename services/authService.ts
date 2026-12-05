import { Types } from "mongoose";
import { Company } from "@/models/Company";
import { User } from "@/models/User";
import { Plan } from "@/models/Plan";
import { PasswordResetToken } from "@/models/PasswordResetToken";
import { hashPassword, verifyPassword } from "@/lib/auth/password";
import { invalidateUserSessions } from "@/lib/auth/session-service";
import { audit } from "@/lib/audit";
import { Errors } from "@/lib/api/errors";
import { sendMail } from "@/lib/email";
import { passwordResetEmail } from "@/lib/email/templates";
import { env } from "@/lib/env";
import { generateToken, hashToken, slugify } from "@/lib/utils/tokens";
import { rateLimit } from "@/lib/rate-limit";
import { generateTotpSecret, otpauthUrl, verifyTotp } from "@/lib/auth/totp";

const RESET_TTL_MS = 60 * 60 * 1000; // 1 hour (spec 6.4)

/** Always resolves successfully so the UI never reveals whether an email exists (spec 6.4). */
export async function requestPasswordReset(email: string) {
  // Per-address cooldown, whatever IPs the requests come from: three mails an
  // hour is plenty for a human and useless for inbox-bombing a victim.
  try { await rateLimit(`pwreset:${email.toLowerCase()}`, 3, 60 * 60_000); } catch { return; }
  const user = await User.findOne({ email, status: "active", archivedAt: null }).select("_id name email").lean();
  if (!user) return;
  const token = generateToken(32);
  // Each new link retires the old ones: only the latest mail works.
  await PasswordResetToken.updateMany({ userId: user._id, usedAt: null }, { $set: { usedAt: new Date() } });
  await PasswordResetToken.create({ userId: user._id, tokenHash: hashToken(token), expiresAt: new Date(Date.now() + RESET_TTL_MS) });
  const link = `${env.APP_URL}/reset-password?token=${token}`;
  /*
   * Fire-and-forget, deliberately. Awaiting the SMTP round trip made real
   * accounts answer measurably slower than unknown ones, which undid the
   * "same message for everyone" reply - and an SMTP outage turned into a 500
   * for real accounts only, confirming them just as clearly.
   */
  void sendMail({ to: user.email, ...passwordResetEmail({ name: user.name, link }) })
    .catch((err) => console.error("[auth] password reset email failed", err));
}

export async function resetPassword(token: string, newPassword: string) {
  // Claimed atomically: find-then-save let two parallel requests both pass the
  // usedAt check and spend the same token twice. Whoever flips usedAt first
  // wins; everyone else sees an already-used link.
  const rec = await PasswordResetToken.findOneAndUpdate(
    { tokenHash: hashToken(token), usedAt: null, expiresAt: { $gt: new Date() } },
    { $set: { usedAt: new Date() } },
  ).lean();
  if (!rec) throw Errors.bad("INVALID_TOKEN", "This reset link is invalid or has expired");
  const user = await User.findById(rec.userId).select("_id name role companyId status");
  if (!user || user.status !== "active") throw Errors.bad("INVALID_TOKEN", "This reset link is invalid or has expired");

  await User.updateOne({ _id: user._id }, { $set: { passwordHash: await hashPassword(newPassword) } });
  await invalidateUserSessions(user._id);
  await audit({ ctx: { userId: String(user._id), role: user.role, name: user.name }, companyId: user.companyId ?? null, entity: "user", entityId: user._id, action: "user.password_reset", summary: `${user.name} reset their password` });
}

/**
 * Step one of turning on 2FA: prove the password, get a fresh secret.
 * The secret is stored but `totpEnabled` stays false until enableTotp sees a
 * working code - so an app that never scanned it cannot lock its owner out.
 */
export async function startTotpSetup(userId: string, password: string): Promise<{ secret: string; otpauth: string }> {
  const user = await User.findById(new Types.ObjectId(userId)).select("+passwordHash email totpEnabled");
  if (!user || !(await verifyPassword(password, user.passwordHash))) {
    throw Errors.bad("WRONG_PASSWORD", "Your password is incorrect");
  }
  if (user.totpEnabled) throw Errors.conflict("TOTP_ALREADY_ON", "Two-factor authentication is already turned on");
  const secret = generateTotpSecret();
  await User.updateOne({ _id: user._id }, { $set: { totpSecret: secret, totpEnabled: false } });
  return { secret, otpauth: otpauthUrl(user.email, secret) };
}

export async function enableTotp(userId: string, code: string) {
  const user = await User.findById(new Types.ObjectId(userId)).select("+totpSecret name role companyId totpEnabled");
  if (!user?.totpSecret) throw Errors.bad("TOTP_NOT_SET_UP", "Set up an authenticator app first");
  if (!verifyTotp(user.totpSecret, code)) throw Errors.bad("TOTP_WRONG_CODE", "That code is not right. Check the app and try again.");
  if (!user.totpEnabled) {
    await User.updateOne({ _id: user._id }, { $set: { totpEnabled: true } });
    await audit({ ctx: { userId, role: user.role, name: user.name }, companyId: user.companyId ?? null, entity: "user", entityId: user._id, action: "user.totp_enabled", summary: `${user.name} turned on two-factor authentication` });
  }
}

export async function disableTotp(userId: string, password: string) {
  const user = await User.findById(new Types.ObjectId(userId)).select("+passwordHash name role companyId totpEnabled");
  if (!user || !(await verifyPassword(password, user.passwordHash))) {
    throw Errors.bad("WRONG_PASSWORD", "Your password is incorrect");
  }
  if (!user.totpEnabled) return;
  await User.updateOne({ _id: user._id }, { $set: { totpSecret: null, totpEnabled: false } });
  await audit({ ctx: { userId, role: user.role, name: user.name }, companyId: user.companyId ?? null, entity: "user", entityId: user._id, action: "user.totp_disabled", summary: `${user.name} turned off two-factor authentication` });
}

export async function changePassword(userId: string, currentPassword: string, newPassword: string, keepSessionId: string) {
  const user = await User.findById(new Types.ObjectId(userId)).select("+passwordHash name role companyId");
  if (!user || !(await verifyPassword(currentPassword, user.passwordHash))) {
    throw Errors.bad("WRONG_PASSWORD", "Your current password is incorrect");
  }
  await User.updateOne({ _id: user._id }, { $set: { passwordHash: await hashPassword(newPassword) } });
  await invalidateUserSessions(user._id, keepSessionId);
  await audit({ ctx: { userId, role: user.role, name: user.name }, companyId: user.companyId ?? null, entity: "user", entityId: user._id, action: "user.password_changed", summary: `${user.name} changed their password` });
}
