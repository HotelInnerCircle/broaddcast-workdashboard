import Link from "next/link";
import { Users, UserPlus, Activity, Coffee, Monitor } from "lucide-react";
import { requirePageRole, type CompanyContext } from "@/lib/auth/context";
import { connectDB } from "@/lib/db/connect";
import { Company } from "@/models/Company";
import { scopeCounts, teamStatusRows, todayAtAGlance, decisionsWaiting } from "@/services/dashboardService";
import { Greeting } from "@/components/dashboard/greeting";
import { DayHero } from "@/components/dashboard/day-hero";
import { QuickTiles, type LauncherTile } from "@/components/dashboard/tiles";
import { StatsCard } from "@/components/dashboard/stats-card";
import { LiveStatus } from "@/components/dashboard/live-status";
import { TodayOverview } from "@/components/dashboard/today-overview";
import { DecisionsWaitingCard } from "@/components/dashboard/decisions-waiting";
import { WorkGateway } from "@/components/dashboard/work-gateway";
import { navigationFor } from "@/config/navigation";
import { ROADMAP_SECTIONS } from "@/config/roadmap";

export const metadata = { title: "HR dashboard" };

export default async function HrDashboardPage() {
  const ctx = (await requirePageRole("HR")) as CompanyContext;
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

  /*
   * The gateway is built from the same navigation the sidebar uses (A129), the
   * way the admin's is - minus the dashboard itself (A142), which on the
   * dashboard is a link to where you already are. The roadmap sections are the
   * shared list, because most of what is not built yet is HR's work.
   */
  const hidden = ((companyDoc as { hiddenNav?: Record<string, string[]> } | null)?.hiddenNav?.HR) ?? [];
  const navGroups = navigationFor("HR", hidden)
    .map((g) => ({ ...g, items: g.items.filter((i) => i.href !== "/hr/dashboard") }))
    .filter((g) => g.items.length > 0);

  /*
   * A83: HR's launcher. People and attendance, not projects and tasks - and
   * every screen their grants actually open. The launcher used to stop at
   * People, Attendance and reports while HR's real day - swipe approvals,
   * leave, the month sign-off, payroll, work sites, shifts - had no way in
   * but the sidebar.
   */
  /*
   * A142 here too: hints say what a screen is for, never a number that is
   * already on this page. "${total} in the company" sat a scroll above a
   * Headcount card with the same figure, and "${working} working now" above
   * both a stat card and the live table that count the same people.
   */
  const hrTiles: LauncherTile[] = [
    { href: "/employees", label: "People", icon: "people", tone: "work", hint: "who works here" },
    { href: "/attendance", label: "Attendance", icon: "attendance", tone: "time-3", hint: "swipes and days" },
    { href: "/attendance/swipes", label: "Swipe approvals", icon: "approvals", tone: "time", badge: waiting.swipes, hint: "taken away from a site" },
    { href: "/leave", label: "Leave", icon: "leave", tone: "time-2", badge: waiting.leave, hint: "requests and balances" },
    { href: "/attendance/authorise", label: "Authorise", icon: "timesheets", tone: "work-3", hint: "sign off the month" },
    { href: "/payroll/payslips", label: "Payroll", icon: "payroll", tone: "admin", hint: "upload payslips" },
    { href: "/teams", label: "Teams", icon: "teams", tone: "work-2", hint: "who reports to whom" },
    { href: "/reports/daily", label: "Daily reports", icon: "report", tone: "admin-2", hint: "what people did" },
    { href: "/reports", label: "Reports", icon: "reports", tone: "admin", hint: "hours and output" },
    { href: "/work-sites", label: "Work sites", icon: "sites", tone: "work", hint: "where swipes count" },
    { href: "/scheduling", label: "Shifts & holidays", icon: "shifts", tone: "time-2", hint: "rosters and the calendar" },
    { href: "/timer", label: "Timer", icon: "timer", tone: "muted", hint: "track your own time" },
    { href: "/chat", label: "Chat", icon: "chat", tone: "muted", hint: "your colleagues" },
  ];

  return (
    <>
      {/*
        A150, at the owner's ask: the HR dashboard is a desktop screen. Its
        work - approving swipes, signing off the month, payroll - is table
        work, and the phone showed a cramped launcher that invited doing it
        badly. On a phone, HR gets told where the screen lives; everything
        else (profile menu, attendance, chat) still works on the phone.
      */}
      <div className="flex min-h-[60vh] flex-col items-center justify-center gap-3 px-6 text-center md:hidden">
        <Monitor className="size-10 text-muted-foreground" />
        <p className="font-display text-[20px]">This dashboard lives on a desktop</p>
        <p className="max-w-xs text-[13.5px] leading-relaxed text-muted-foreground">
          Approvals, the month sign-off and payroll are table work. Open WorkPulse on your
          computer for the HR dashboard - the rest of the app still works here on your phone.
        </p>
        <Link href="/profile" className="mt-2 rounded-full bg-primary px-5 py-2.5 text-[14px] font-semibold text-primary-foreground">
          Open the menu
        </Link>
      </div>

      <div className="hidden md:block">
        <Greeting name={ctx.name} timezone={ctx.company!.timezone} subtitle="People and attendance" />
        <div className="mb-4 mt-5"><DayHero /></div>
        <QuickTiles tiles={hrTiles} className="mb-6" />

        {/* The two questions HR opens this screen with: what is waiting on me, and who is in. */}
        <div className="mb-6 grid gap-4 lg:grid-cols-2">
          <DecisionsWaitingCard waiting={waiting} />
          <TodayOverview today={today} />
        </div>

        {/*
          Everything HR can do, on one screen (A129) - with the roadmap named
          rather than omitted. Above the numbers, in the admin page's order: the
          wall of links is what you scan for the screen you open twice a year,
          and the counts below belong next to the live table they summarise.
        */}
        <div className="mb-6">
          <h2 className="mb-3 font-display text-[22px]">Everything in one place</h2>
          <WorkGateway groups={navGroups} extra={ROADMAP_SECTIONS} />
        </div>

        {/*
          A142 for HR: the row said five things, three of them said elsewhere.
          "Total employees" repeated the People tile's hint, "Currently working"
          sat beside a Today card reading "On duty now" with no word on why the
          two differed, and "Offline" was arithmetic on the other four. What is
          left is one number per card that appears nowhere else - and "Timers
          running" is named for what it counts, which is not the same claim as
          having swiped on duty.
        */}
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
