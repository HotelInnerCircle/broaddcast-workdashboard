import Link from "next/link";
import { Types } from "mongoose";
import { ArrowRight, BriefcaseBusiness } from "lucide-react";
import { requirePageRole, type CompanyContext } from "@/lib/auth/context";
import { connectDB } from "@/lib/db/connect";
import { scoped } from "@/lib/db/scoped";
import { DailyReport } from "@/models/DailyReport";
import { decisionsWaiting } from "@/services/dashboardService";
import { hoursSummary } from "@/services/timesheetService";
import { companyClock } from "@/lib/time/company-clock";
import { Greeting } from "@/components/dashboard/greeting";
import { MobileHome, type MobileAlert } from "@/components/dashboard/mobile-home";
import { DayHero } from "@/components/dashboard/day-hero";
import { QuickTiles, type LauncherTile } from "@/components/dashboard/tiles";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { formatDuration } from "@/lib/utils/dates";

export const metadata = { title: "My dashboard" };

/**
 * HR's own working day (A152). HR is an employee too - they swipe, run a
 * timer, draw a payslip - and this screen is that life: the same home an
 * employee gets. Running the company happens in the Payroll console, one
 * click away; the two kept crowding one screen, and the person who suffered
 * was HR at 9am looking for their own swipe button under a wall of queues.
 */
export default async function HrDashboardPage() {
  const ctx = (await requirePageRole("HR")) as CompanyContext;
  await connectDB();
  const today = (await companyClock(ctx.companyId)).dayOf(new Date());
  const [hours, reportToday, waiting] = await Promise.all([
    hoursSummary(ctx, ctx.userId),
    scoped(DailyReport, ctx).exists({ userId: new Types.ObjectId(ctx.userId), date: today }),
    decisionsWaiting(ctx),
  ]);
  const reportDone = Boolean(reportToday);
  const queue = waiting.swipes + waiting.leave + waiting.advances + waiting.faces;

  // Personal tiles only - the company-running screens live in the console.
  const tiles: LauncherTile[] = [
    { href: "/swipe", label: "Swipe", icon: "swipe", tone: "time-3", hint: "on and off duty" },
    { href: "/timer", label: "Timer", icon: "timer", tone: "time", hint: "start and stop work" },
    { href: "/attendance", label: "Attendance", icon: "attendance", tone: "time-2", hint: "your month at a glance" },
    { href: "/timesheets", label: "Timesheets", icon: "timesheets", tone: "work-3", hint: "your hours, day by day" },
    { href: "/leave", label: "Leave", icon: "leave", tone: "work-2", hint: "ask for time off" },
    { href: "/daily-report", label: "Daily report", icon: "report", tone: "admin", hint: "what you did today" },
    { href: "/my/payslips", label: "My payslips", icon: "payroll", tone: "admin-2", hint: "what you were paid" },
    { href: "/chat", label: "Chat", icon: "chat", tone: "muted", hint: "your colleagues" },
  ];

  /*
   * On the phone, one line points at the biggest pile: the console is a
   * desktop room, but the fact that work waits there should still reach the
   * pocket. The personal report nag comes second - money and approvals first.
   */
  const alert: MobileAlert | null = queue > 0
    ? { href: waiting.swipes > 0 ? "/attendance/swipes" : waiting.leave > 0 ? "/leave" : waiting.advances > 0 ? "/payroll/advances" : "/settings?tab=face", text: `${queue} approval${queue === 1 ? "" : "s"} waiting on you`, tone: "warning" }
    : !reportDone
      ? { href: "/daily-report", text: "Daily report not written yet", tone: "warning" }
      : null;

  return (
    <>
      <MobileHome tiles={tiles} alert={alert} timezone={ctx.company!.timezone} />

      <div className="hidden md:block">
        <Greeting name={ctx.name} timezone={ctx.company!.timezone} subtitle="Your own day - the company lives in the console" />

        {/* The door to the other life, with the day's pile on it. */}
        <Link
          href="/payroll/dashboard"
          data-cta
          className="mt-5 flex items-center gap-4 rounded-[22px] bg-primary px-5 py-4 text-primary-foreground shadow-card transition-opacity hover:opacity-95"
        >
          <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-white/15">
            <BriefcaseBusiness className="size-5" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block font-display text-[18px] leading-tight">Payroll console</span>
            <span className="block text-[13px] opacity-85">
              {queue > 0 ? `${queue} decision${queue === 1 ? "" : "s"} waiting on you` : "Nothing waiting - all settled"}
              {" - people, attendance decisions, departments, payroll"}
            </span>
          </span>
          <ArrowRight className="size-5 shrink-0" />
        </Link>

        <div className="mt-4"><DayHero /></div>
        <QuickTiles tiles={tiles} className="mt-4" />

        <div className="mt-6 grid gap-6 lg:grid-cols-3">
          <Card>
            <CardHeader><CardTitle>This week</CardTitle><CardDescription>Your tracked hours.</CardDescription></CardHeader>
            <CardContent className="pt-0">
              <p className="font-display text-[34px] leading-none">{formatDuration(hours.weekSeconds)}</p>
              <div className="mt-3 h-2 overflow-hidden rounded-full bg-muted">
                <div className="h-2 rounded-full bg-primary" style={{ width: `${Math.min(100, (hours.weekSeconds / (40 * 3600)) * 100)}%` }} />
              </div>
              <p className="mt-2.5 text-xs text-muted-foreground">of 40h · {formatDuration(hours.todaySeconds)} today · {formatDuration(hours.monthSeconds)} this month</p>
            </CardContent>
          </Card>

          <Card>
            <CardHeader><CardTitle>Needs you</CardTitle></CardHeader>
            <CardContent className="space-y-2.5 pt-0">
              {queue > 0 && (
                <Link href="/payroll/dashboard" data-cta className="flex items-center gap-3 rounded-2xl bg-warning-soft px-4 py-3 text-sm font-semibold text-tile-warning-fg">
                  <span className="size-2 shrink-0 rounded-full bg-warning" />
                  {queue} approval{queue === 1 ? "" : "s"} in the console
                </Link>
              )}
              {!reportDone && (
                <Link href="/daily-report" data-cta className="flex items-center gap-3 rounded-2xl bg-warning-soft px-4 py-3 text-sm font-semibold text-tile-warning-fg">
                  <span className="size-2 shrink-0 rounded-full bg-warning" />
                  Write today’s report
                </Link>
              )}
              {queue === 0 && reportDone && <p className="text-sm text-muted-foreground">Nothing needs your attention.</p>}
            </CardContent>
          </Card>

          <Card>
            <CardHeader><CardTitle>Payslips missing</CardTitle><CardDescription>{waiting.periodLabel}</CardDescription></CardHeader>
            <CardContent className="pt-0">
              <p className="font-display text-[34px] leading-none">{waiting.payslipsMissing}</p>
              <p className="mt-2.5 text-xs text-muted-foreground">
                {waiting.payslipsMissing > 0 ? "people not yet paid this cycle - generate them in the console" : "everyone is paid for this cycle"}
              </p>
            </CardContent>
          </Card>
        </div>
      </div>
    </>
  );
}
