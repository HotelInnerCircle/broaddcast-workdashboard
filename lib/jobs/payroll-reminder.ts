import { Company } from "../../models/Company";
import { User } from "../../models/User";
import { Payslip } from "../../models/Payslip";
import { CompanyMembership } from "../../models/CompanyMembership";
import { unscopedOptions } from "../db/scoped";
import { buildClock } from "../time/company-clock";
import { payrollMonthOf, payrollPeriod } from "../time/payroll-period";
import { CLOCKED_ROLES } from "../permissions";
import { notify } from "../../services/notificationService";

/**
 * "The payroll month has closed and N people have no payslip yet" (A143).
 *
 * Payroll deliberately never runs itself - a run fired while a leave request is
 * still pending pays somebody wrong, silently. What CAN be automatic is the
 * remembering: once a company's payroll period closes, the people who can
 * generate payslips are told how many are missing, once, with a link to the
 * screen that settles it. The nagging stays on the dashboard card; this is the
 * knock on the door.
 *
 * Who is told: the company's own HR and admins, plus anyone granted HR or admin
 * here from a sister company (A-group) - for the group's shape, that is exactly
 * the one HR who covers three companies and the head HR who covers all.
 */
const REMIND_WINDOW_DAYS = 10;

/**
 * The most recently *closed* period for a company day, and how many days ago it
 * closed - pure, so the January rollover and the window can be tested without a
 * database.
 */
export function closedPeriodFor(startDay: number, today: string) {
  const [cy, cm] = payrollMonthOf(startDay, today).split("-").map(Number);
  const closedKey = cm === 1 ? `${cy - 1}-12` : `${cy}-${String(cm - 1).padStart(2, "0")}`;
  const period = payrollPeriod(startDay, closedKey);
  const daysSinceClose = Math.floor((Date.parse(today) - Date.parse(period.to)) / 86_400_000);
  return { closedKey, period, daysSinceClose, due: daysSinceClose >= 1 && daysSinceClose <= REMIND_WINDOW_DAYS };
}

export async function sendPayrollReminders(now = new Date()) {
  let sent = 0;
  const companies = await Company.find({ status: "active" })
    .select("name timezone workingHours workingDays lateThresholdMinutes payrollStartDay").lean();

  for (const c of companies) {
    try {
      const clock = buildClock({ timezone: c.timezone, workingHours: c.workingHours ?? { start: "09:00", end: "18:00" }, workingDays: c.workingDays, lateThresholdMinutes: c.lateThresholdMinutes });
      const today = clock.dayOf(now);
      const startDay = (c.payrollStartDay as number | undefined) ?? 1;

      /*
       * Only in the days right after the close. The window is not how often it
       * nags - the dedupe key makes it once per period per person - it is what
       * stops a fresh deployment, or a company created mid-year, announcing a
       * months-old period as news.
       */
      const { closedKey, period, due } = closedPeriodFor(startDay, today);
      if (!due) continue;

      const [staff, slips] = await Promise.all([
        User.find({ companyId: c._id, archivedAt: null, status: "active", role: { $in: CLOCKED_ROLES } }).select("_id").lean(),
        Payslip.find({ companyId: c._id, period: closedKey }).setOptions(unscopedOptions).select("userId").lean(),
      ]);
      if (staff.length === 0) continue;
      const paid = new Set(slips.map((s) => String(s.userId)));
      const missing = staff.filter((p) => !paid.has(String(p._id))).length;
      if (missing === 0) continue;

      const [locals, visitors] = await Promise.all([
        User.find({ companyId: c._id, archivedAt: null, status: "active", role: { $in: ["HR", "COMPANY_ADMIN"] } }).select("_id").lean(),
        CompanyMembership.find({ companyId: c._id }).select("userId").lean(),
      ]);
      const recipients = new Set([...locals.map((u) => String(u._id)), ...visitors.map((m) => String(m.userId))]);

      for (const uid of recipients) {
        const n = await notify(c._id, {
          userId: uid,
          type: "PAYROLL_DUE",
          title: `Payroll for ${period.label} is ready to run`,
          body: `${missing} of ${staff.length} payslips are not generated yet (${c.name}).`,
          link: "/payroll/payslips",
          // Once per person per period, however often the job sweeps.
          dedupeKey: `payroll:${uid}:${String(c._id)}:${closedKey}`,
        });
        if (n) sent++;
      }
    } catch (err) {
      // One company's bad data must not silence the reminders for the rest.
      console.error(`[jobs] payroll reminder failed for company ${c._id}`, err);
    }
  }
  return { sent };
}
