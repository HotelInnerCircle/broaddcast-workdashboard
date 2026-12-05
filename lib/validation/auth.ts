import { z } from "zod";
import { email, password, personName } from "./common";

export const loginSchema = z.object({
  email,
  password: z.string().min(1, "Enter your password"),
  /** Only asked for once the server says the account has 2FA turned on. */
  totp: z.string().optional(),
});
export type LoginInput = z.infer<typeof loginSchema>;

export const totpSetupSchema = z.object({ password: z.string().min(1, "Enter your password") });
export const totpEnableSchema = z.object({ code: z.string().regex(/^\s*\d{6}\s*$/, "Enter the 6-digit code") });
export const totpDisableSchema = z.object({ password: z.string().min(1, "Enter your password") });

export const forgotPasswordSchema = z.object({ email });
export const resetPasswordSchema = z.object({ token: z.string().min(32).max(128), password });
export const acceptInviteSchema = z.object({ name: personName, password });

export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1, "Enter your current password"),
  newPassword: password,
});
