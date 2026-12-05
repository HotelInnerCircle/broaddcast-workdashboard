import Link from "next/link";
import { Users, UserPlus, Activity, Coffee, Monitor } from "lucide-react";
import { requirePagePermission, type CompanyContext } from "@/lib/auth/context";
import { connectDB } from "@/lib/db/connect";
import { Company } from "@/models/Company";
import { scopeCounts, teamStatusRows, todayAtAGlance, decisionsWaiting } from "@/services/dashboardService";
import { PageHeader } from "@/components/ui/page-header";
import { QuickTiles, type LauncherTile } from "@/components/dashboard/tiles";
import { StatsCard } from "@/components/dashboard/stats-card";
import { LiveStatus } from "@/components/dashboard/live-status";
import { TodayOverview } from "@/components/dashboard/today-overview";
import { DecisionsWaitingCard } from "@/components/dashboard/decisions-waiting";
import { DepartmentsCard } from "@/components/payroll/departments-card";
import { WorkGateway } from "@/components/dashboard/work-gateway";
import { navigationFor } from "@/config/navigation";
import { ROADMAP_SECTIONS } from "@/config/roadmap";

export const metadata = { title: "Payroll console" };

/**
 * The Payroll console (A152): everything HR does *to* the company, in one
 * room - approvals, the month sign-off, payroll, departments, the live board.
 * HR's own working day (their swipes, timer, payslips) lives on their
 * dashboard instead, because HR is an employee too and the two lives kept
 * crowding one screen. Guarded by the payroll grant, so HR and the company
 * admin see it and nobody else does.
 */
export default async function PayrollConsolePage() {
  const ctx = (await requirePagePermission("payslips", "view")) as CompanyContext;
  await connectDB();
  const [counts, rows, today, waiting, companyDoc] = await Promise.all([
    scopeCounts(ctx),
    teamStatusRows(ctx),
    todayAtAGlance(ctx),
    decisionsWaiting(ctx),
    Company.findById(ctx.companyId).select("hiddenNav").lean(),
  ]);
  const working = rows.filter((r) => r.presence === "working").length;
  const onBreak = rows.filter((r) => r.presence === "break").length;

  // The gateway is the same navigation the sidebar uses (A129), minus this
  // screen itself and minus the person's own dashboard - both are "here".
  const hidden = ((companyDoc as { hiddenNav?: Record<string, string[]> } | null)?.hiddenNav?.[ctx.role] as string[] | undefined) ?? [];
  const navGroups = navigationFor(ctx.role, hidden)
    .map((g) => ({ ...g, items: g.items.filter((i) => i.href !== "/payroll/dashboard" && !i.href.endsWith("/dashboard")) }))
    .filter((g) => g.items.length > 0);

  // The console's launcher: the company-running screens, grouped by the day's flow.
  const tiles: LauncherTile[] = [
    { href: "/employees", label: "People", icon: "people", tone: "work", hint: "who works here" },
    { href: "/attendance/swipes", label: "Swipe approvals", icon: "approvals", tone: "time", badge: waiting.swipes, hint: "taken away from a site" },
    { href: "/leave", label: "Leave", icon: "leave", tone: "time-2", badge: waiting.leave, hint: "requests and balances" },
    { href: "/attendance/authorise", label: "Authorise", icon: "timesheets", tone: "work-3", hint: "mark and sign off days" },
    { href: "/payroll/payslips", label: "Payroll", icon: "payroll", tone: "admin", hint: "generate payslips" },
    { href: "/payroll/advances", label: "Advances", icon: "payroll", tone: "admin-2", badge: waiting.advances, hint: "money asked early" },
    { href: "/teams", label: "Teams", icon: "teams", tone: "work-2", hint: "who reports to whom" },
    { href: "/reports/daily", label: "Daily reports", icon: "report", tone: "admin-2", hint: "what people did" },
    { href: "/reports", label: "Reports", icon: "reports", tone: "admin", hint: "hours and output" },
    { href: "/work-sites", label: "Work sites", icon: "sites", tone: "work", hint: "where swipes count" },
    { href: "/scheduling", label: "Shifts & holidays", icon: "shifts", tone: "time-2", hint: "rosters and the calendar" },
    { href: "/attendance", label: "Attendance", icon: "attendance", tone: "time-3", hint: "swipes and days" },
  ];

  return (
    <>
      {/* A150: console work is table work; on a phone it says where it lives. */}
      <div className="flex min-h-[60vh] flex-col items-center justify-center gap-3 px-6 text-center md:hidden">
        <Monitor className="size-10 text-muted-foreground" />
        <p className="font-display text-[20px]">The console lives on a desktop</p>
        <p className="max-w-xs text-[13.5px] leading-relaxed text-muted-foreground">
          Approvals, the month sign-off and payroll are table work. Open WorkPulse on your
          computer - the rest of the app still works here on your phone.
        </p>
        <Link href="/profile" className="mt-2 rounded-full bg-primary px-5 py-2.5 text-[14px] font-semibold text-primary-foreground">
          Open the menu
        </Link>
      </div>

      <div className="hidden md:block">
        <PageHeader title="Payroll console" description="Running the company: people, attendance decisions, money. Your own working day is on your dashboard." />
        <QuickTiles tiles={tiles} className="mb-6" />

        {/* The two questions this room is opened with: what waits on me, and who is in. */}
        <div className="mb-6 grid gap-4 lg:grid-cols-2">
          <DecisionsWaitingCard waiting={waiting} />
          <TodayOverview today={today} />
        </div>

        {/* A152: departments are created here and only here; the employee form picks from this list. */}
        <div className="mb-6">
          <DepartmentsCard />
        </div>

        <div className="mb-6">
          <h2 className="mb-3 font-display text-[22px]">Everything in one place</h2>
          <WorkGateway groups={navGroups} extra={ROADMAP_SECTIONS} />
        </div>

        <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
          <StatsCard label="Headcount" value={counts.total} hint="active accounts" icon={Users} />
          <StatsCard label="Pending invites" value={counts.invited} hint="yet to join" icon={UserPlus} tone="warning" />
          <StatsCard label="Timers running" value={working} hint="tracking work right now" icon={Activity} tone="success" />
          <StatsCard label="On break" value={onBreak} icon={Coffee} tone="info" />
        </div>

        <div className="mt-6">
          <LiveStatus initial={JSON.parse(JSON.stringify(rows))} title="Live employee status" />
        </div>
      </div>
    </>
  );
}
