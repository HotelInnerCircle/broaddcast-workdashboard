"use client";
import { useEffect, useState } from "react";
import { ChevronLeft, ChevronRight, PersonStanding, CalendarX2, CirclePlus, Clock } from "lucide-react";
import { api, ClientApiError } from "@/lib/api/client";
import { ErrorState } from "@/components/ui/empty-state";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils/cn";

/**
 * A person's month as a calendar (A146): one chip per day, the way attendance
 * apps print it - P, HD, WO, A - because a month of rows hides the shape of a
 * month and a grid shows it at a glance.
 *
 * Built on the ledger endpoint, which is the single place that decides what a
 * day was worth, so this calendar, the list view, and the payslip computed
 * from the same month can never disagree. The grid follows the company's
 * payroll cycle, not the calendar month, for the same reason.
 */

export interface LedgerDay {
  date: string; weekday: string; kind: string; detail: string | null;
  clockIn: string | null; clockOut: string | null; workSeconds: number;
  payable: boolean; lateByMinutes: number | null; earlyByMinutes: number | null; swipes: number;
}
export interface Ledger {
  userId: string; userName: string; month: string;
  periodFrom: string; periodTo: string; periodLabel: string;
  shiftStart: string; shiftEnd: string; joinedOn: string;
  days: LedgerDay[];
  summary: { workingDays: number; present: number; late: number; halfDay: number; absent: number; leave: number; lossOfPay: number; holidays: number; weekOffs: number; payableDays: number; totalHours: number };
}

const LEAVE_CODE: Record<string, string> = {
  "Privilege Leave": "PL", "Casual Leave": "CL", "Sick Leave": "SL",
  "Comp Off": "CO", "Loss of Pay": "LOP", "On Duty": "OD",
};

/** What the chip says and how it is painted, per kind of day. */
export function chipFor(d: LedgerDay): { code: string; cls: string; title: string } | null {
  switch (d.kind) {
    case "Present": return { code: "P", cls: "bg-success text-white", title: "Present" };
    case "Late": return { code: "LI", cls: "bg-emerald-800 text-white", title: `Late in${d.lateByMinutes ? ` by ${d.lateByMinutes} min` : ""}` };
    case "Half Day": return { code: "HD", cls: "bg-warning text-black/80", title: "Half day" };
    case "Absent": return { code: "A", cls: "bg-danger text-white", title: "Absent" };
    case "Week off": return { code: "WO", cls: "bg-amber-800 text-white", title: "Week off" };
    case "Holiday": return { code: "H", cls: "bg-violet-600 text-white", title: d.detail ?? "Holiday" };
    case "Leave": {
      const code = LEAVE_CODE[d.detail ?? ""] ?? "L";
      const cls = code === "LOP" ? "bg-rose-800 text-white" : code === "OD" ? "bg-emerald-600 text-white" : "bg-teal-700 text-white";
      return { code, cls, title: d.detail ?? "Leave" };
    }
    default: return null; // Upcoming, Before joining: a bare day number says it best.
  }
}

const monthShort = (iso: string) => new Date(`${iso}T12:00:00Z`).toLocaleDateString("en-GB", { month: "short", timeZone: "UTC" });
const yearOf = (iso: string) => iso.slice(0, 4);

export function shiftMonth(month: string, by: number): string {
  const [y, m] = month.split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 1 + by, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}

/**
 * "Oct (2026) - Nov (2026)" when the payroll cycle crosses months, like the
 * heading on a printed register; one month named once when it does not.
 */
export function periodHeading(data: Ledger): string {
  const crosses = data.periodFrom.slice(0, 7) !== data.periodTo.slice(0, 7);
  return crosses
    ? `${monthShort(data.periodFrom)} (${yearOf(data.periodFrom)}) - ${monthShort(data.periodTo)} (${yearOf(data.periodTo)})`
    : `${monthShort(data.periodFrom)} (${yearOf(data.periodFrom)})`;
}

/**
 * Overtime: time past the shift on a working day, plus everything worked on
 * days off. Counted from closed days only - an open day is not overtime yet.
 */
export function otSecondsFor(data: Ledger): number {
  const [sh, sm] = data.shiftStart.split(":").map(Number);
  const [eh, em] = data.shiftEnd.split(":").map(Number);
  let shiftSeconds = (eh * 60 + em - (sh * 60 + sm)) * 60;
  if (shiftSeconds <= 0) shiftSeconds += 24 * 3600;
  return data.days.reduce((sum, d) => {
    if (!d.clockOut || !d.workSeconds) return sum;
    if (d.kind === "Week off" || d.kind === "Holiday") return sum + d.workSeconds;
    return sum + Math.max(0, d.workSeconds - shiftSeconds);
  }, 0);
}

export function AttendanceCalendar() {
  const [month, setMonth] = useState(() => new Date().toISOString().slice(0, 7));
  const [data, setData] = useState<Ledger | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let gone = false;
    setData(null); setError(null);
    api<Ledger>(`/api/reports/ledger?month=${month}`)
      .then((d) => { if (!gone) setData(d); })
      .catch((e) => { if (!gone) setError(e instanceof ClientApiError ? e.message : "Could not load the month"); });
    return () => { gone = true; };
  }, [month]);

  if (error) return <ErrorState message={error} onRetry={() => setMonth((m) => m)} />;
  if (!data) return <div className="space-y-3"><Skeleton className="h-80 rounded-2xl" /><Skeleton className="h-40 rounded-2xl" /></div>;

  const heading = periodHeading(data);

  // Pad the first week so Monday leads, the way the reference register reads.
  const firstDow = (new Date(`${data.periodFrom}T12:00:00Z`).getUTCDay() + 6) % 7;
  const cells: (LedgerDay | null)[] = [...Array<null>(firstDow).fill(null), ...data.days];

  // Physically in: any day their body produced a clock-in, whatever it became.
  const physicallyPresent = data.days.filter((d) => d.clockIn).length;
  // Worked on a day nobody asked them to: a week off or a holiday with a swipe.
  const extraDays = data.days.filter((d) => (d.kind === "Week off" || d.kind === "Holiday") && d.clockIn).length;

  const otHours = Math.round((otSecondsFor(data) / 3600) * 100) / 100;

  return (
    <div className="mx-auto w-full max-w-2xl space-y-4">
      <div className="rounded-[22px] bg-card p-4 shadow-card ring-1 ring-border/50 sm:p-5">
        <div className="flex items-center justify-between gap-2">
          <button type="button" aria-label="Previous month" onClick={() => setMonth((m) => shiftMonth(m, -1))} className="flex size-9 items-center justify-center rounded-full hover:bg-muted">
            <ChevronLeft className="size-5" />
          </button>
          <p className="text-center font-display text-[18px]">{heading}</p>
          <button type="button" aria-label="Next month" onClick={() => setMonth((m) => shiftMonth(m, 1))} className="flex size-9 items-center justify-center rounded-full hover:bg-muted">
            <ChevronRight className="size-5" />
          </button>
        </div>

        <div className="mt-4 grid grid-cols-7 gap-1.5 sm:gap-2">
          {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((d) => (
            <p key={d} className="pb-1 text-center text-[12.5px] font-bold">{d}</p>
          ))}
          {cells.map((d, i) => {
            if (!d) return <span key={`pad-${i}`} />;
            const chip = chipFor(d);
            return (
              <div
                key={d.date}
                title={chip ? `${d.date}: ${chip.title}` : d.date}
                className={cn("flex flex-col items-center gap-1 rounded-xl bg-muted/60 px-0.5 py-1.5", d.kind === "Before joining" && "opacity-40")}
              >
                <span className="text-[14px] font-semibold tabular-nums">{Number(d.date.slice(8, 10))}</span>
                {chip
                  ? <span className={cn("flex h-[22px] min-w-[26px] items-center justify-center rounded-md px-1 text-[10.5px] font-bold leading-none", chip.cls)}>{chip.code}</span>
                  : <span className="h-[22px]" />}
              </div>
            );
          })}
        </div>

        <p className="mt-3 text-center text-[10.5px] leading-relaxed text-muted-foreground">
          P Present &middot; LI Late in &middot; HD Half day &middot; A Absent &middot; WO Week off &middot; H Holiday &middot; SL/CL/PL/CO Leave &middot; OD On duty &middot; LOP Loss of pay
        </p>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <SummaryTile icon={PersonStanding} label="Physical Present" value={String(physicallyPresent)} />
        <SummaryTile icon={CalendarX2} label="Absent Days" value={String(data.summary.absent)} danger />
        <SummaryTile icon={CirclePlus} label="Extra Days" value={String(extraDays)} />
        <SummaryTile icon={Clock} label="OT" value={`${otHours} hrs`} />
      </div>
    </div>
  );
}

function SummaryTile({ icon: Icon, label, value, danger }: { icon: React.ComponentType<{ className?: string }>; label: string; value: string; danger?: boolean }) {
  return (
    <div className="rounded-2xl bg-card p-4 shadow-card ring-1 ring-border/50">
      <p className="flex items-center gap-1.5 text-[12.5px] font-semibold text-muted-foreground">
        <Icon className={cn("size-4", danger && "text-danger")} />{label}
      </p>
      <p className="mt-1.5 font-display text-[26px] leading-none tabular-nums">{value}</p>
    </div>
  );
}
