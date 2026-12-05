import crypto from "crypto";
import type { NextRequest } from "next/server";
import { connectDB } from "@/lib/db/connect";
import { env } from "@/lib/env";
import { autoCloseForgotten } from "@/services/attendanceService";
import { sendReminders } from "@/lib/jobs/reminders";
import { purgeExpiredSwipePhotos } from "@/lib/jobs/retention";
import { sendPayrollReminders } from "@/lib/jobs/payroll-reminder";

export const dynamic = "force-dynamic";

/**
 * The scheduled work, runnable from outside (A-serverless).
 *
 * The in-process scheduler in lib/jobs runs only where the server is a
 * long-lived node process. On Vercel and friends there is no such process, so
 * nothing auto-closes forgotten clock-outs, nothing reminds, nothing purges.
 * This endpoint is the same work behind a bearer secret: point the platform's
 * cron (or any pinger) at it every 5 minutes.
 *
 * Every job here is idempotent, so running both this and the in-process
 * scheduler is harmless - a double sweep finds nothing the first one missed.
 */
function authorized(req: NextRequest): boolean {
  const secret = env.CRON_SECRET;
  if (!secret) return false; // unset = endpoint off, never open
  const header = req.headers.get("authorization") ?? "";
  const given = header.startsWith("Bearer ") ? header.slice(7) : "";
  const a = Buffer.from(given);
  const b = Buffer.from(secret);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

export async function GET(req: NextRequest) {
  if (!authorized(req)) {
    // 404 rather than 401: an endpoint that answers "wrong secret" confirms
    // there is a secret to guess at.
    return Response.json({ error: { code: "NOT_FOUND", message: "Not found" } }, { status: 404 });
  }
  await connectDB();
  const results: Record<string, unknown> = {};
  try { results.autoClose = await autoCloseForgotten(); }
  catch (err) { results.autoClose = "failed"; console.error("[cron] auto-close failed", err); }
  try { results.reminders = await sendReminders(); }
  catch (err) { results.reminders = "failed"; console.error("[cron] reminders failed", err); }
  try { results.payroll = await sendPayrollReminders(); }
  catch (err) { results.payroll = "failed"; console.error("[cron] payroll reminders failed", err); }
  try { results.retention = await purgeExpiredSwipePhotos(); }
  catch (err) { results.retention = "failed"; console.error("[cron] retention failed", err); }
  return Response.json({ ok: true, results });
}
