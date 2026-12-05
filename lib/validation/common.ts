import { z } from "zod";

export const objectId = z.string().regex(/^[a-f\d]{24}$/i, "Invalid id");
export const email = z.string().trim().email("Enter a valid email address").max(254).transform((v) => v.toLowerCase());
export const password = z
  .string()
  .min(8, "Password must be at least 8 characters")
  // bcrypt only reads the first 72 bytes; accepting more silently ignores the
  // rest, so "max 72" is the honest limit rather than a tighter policy.
  .max(72, "Password must be at most 72 characters")
  .regex(/[A-Za-z]/, "Password must contain a letter")
  .regex(/\d/, "Password must contain a number");
export const personName = z.string().trim().min(2, "Name is too short").max(120);
export const hhmm = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Use HH:MM (24-hour)");

/**
 * A date field: either a date-only string (YYYY-MM-DD, interpreted later as midnight in the
 * company timezone via parseDateInput) or a full timestamp. Null clears the field.
 */
export const dateInput = z.union([z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD"), z.coerce.date()]).nullable().optional();
