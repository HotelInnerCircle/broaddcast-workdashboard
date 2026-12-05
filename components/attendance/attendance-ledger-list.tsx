"use client";
import { useEffect, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { api, ClientApiError } from "@/lib/api/client";
import { Avatar } from "@/components/ui/avatar";
import { ErrorState } from "@/components/ui/empty-state";
import { Skeleton } from "@/components/ui/skeleton";
import { useAuth } from "@/hooks/useAuth";
import { formatDateTime } from "@/lib/utils/dates";
import { cn } from "@/lib/utils/cn";
import {
  chipFor, otSecondsFor, periodHeading, shiftMonth,
  type Ledger, type LedgerDay,
} from "./attendance-calendar";
import { ROLE_LABEL } from "@/types";

/**
 * The same month as the calendar, read as a register (A146): a summary card
 * up top - P / A / L counts, overtime, how much time arrived late and left
 * early - then one card per day with the in and out, the way the reference
 * attendance apps print it. Same ledger endpoint as the calendar and the
 * payslip, so the three can never disagree.
 */

const timeOf = (iso: string | null) => (iso ? formatDateTime(iso).split(", ")[1] : "--");
const hhmm = (minutes: number) => `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;

export function AttendanceLedgerList() {
  const me = useAuth();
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
  if (!data) return <div className="space-y-3"><Skeleton className="h-36 rounded-2xl" /><Skeleton className="h-64 rounded-2xl" /></div>;

  const s = data.summary;
  // Half a day present is half a day, the way registers count it: P can be 21.5.
  const pDays = s.present + s.late + s.halfDay * 0.5;
  const shown = data.days.filter((d) => d.kind !== "Upcoming" && d.kind !== "Before joining");

  const lateDays = data.days.filter((d) => (d.lateByMinutes ?? 0) > 0);
  const earlyDays = data.days.filter((d) => (d.earlyByMinutes ?? 0) > 0);
  const lateMinutes = lateDays.reduce((n, d) => n + (d.lateByMinutes ?? 0), 0);
  const earlyMinutes = earlyDays.reduce((n, d) => n + (d.earlyByMinutes ?? 0), 0);
  const otHours = Math.round((otSecondsFor(data) / 3600) * 100) / 100;

  return (
    <div className="mx-auto w-full max-w-2xl space-y-4">
      <div className="flex items-center justify-between gap-2">
        <button type="button" aria-label="Previous month" onClick={() => setMonth((m) => shiftMonth(m, -1))} className="flex size-9 items-center justify-center rounded-full hover:bg-muted">
          <ChevronLeft className="size-5" />
        </button>
        <p className="text-center font-display text-[17px]">{periodHeading(data)}</p>
        <button type="button" aria-label="Next month" onClick={() => setMonth((m) => shiftMonth(m, 1))} className="flex size-9 items-center justify-center rounded-full hover:bg-muted">
          <ChevronRight className="size-5" />
        </button>
      </div>

      {/* The month's verdict, before its days. */}
      <div className="rounded-[22px] bg-card p-4 shadow-card ring-1 ring-border/50">
        <div className="flex items-start gap-3">
          <Avatar name={data.userName || me.name} src={me.avatarUrl} size="lg" />
          <div className="min-w-0 flex-1">
            <p className="truncate font-display text-[18px]">{data.userName || me.name}</p>
            <p className="text-[12.5px] text-muted-foreground">{ROLE_LABEL[me.role]}</p>
            <div className="mt-2 flex flex-wrap gap-1.5">
              <span className="rounded-md bg-success px-2 py-1 text-[11.5px] font-bold text-white">P: {pDays.toFixed(1)}</span>
              <span className="rounded-md bg-danger px-2 py-1 text-[11.5px] font-bold text-white">A: {s.absent.toFixed(1)}</span>
              <span className="rounded-md bg-teal-700 px-2 py-1 text-[11.5px] font-bold text-white">L: {s.leave.toFixed(1)}</span>
            </div>
            <p className="mt-2 text-[12.5px] font-semibold">OT: {otHours} hrs</p>
          </div>
          <dl className="shrink-0 space-y-2 text-right">
            <div>
              <dt className="text-[11.5px] text-muted-foreground">Late in : {lateDays.length}</dt>
              <dd className="text-[14px] font-bold tabular-nums text-danger">{hhmm(lateMinutes)}</dd>
            </div>
            <div>
              <dt className="text-[11.5px] text-muted-foreground">Left early : {earlyDays.length}</dt>
              <dd className="text-[14px] font-bold tabular-nums text-warning">{hhmm(earlyMinutes)}</dd>
            </div>
          </dl>
        </div>
      </div>

      {/* One card per day, newest last, like the register it copies. */}
      <div className="space-y-2.5">
        {shown.map((d) => <DayCard key={d.date} d={d} />)}
      </div>
    </div>
  );
}

function DayCard({ d }: { d: LedgerDay }) {
  const chip = chipFor(d);
  const worked = d.kind === "Present" || d.kind === "Late" || d.kind === "Half Day" || Boolean(d.clockIn);
  return (
    <div className="flex items-center gap-4 rounded-2xl bg-card px-4 py-3.5 shadow-card ring-1 ring-border/50">
      <div className="flex w-12 shrink-0 flex-col items-center gap-1.5">
        <span className="font-display text-[18px] leading-none">{chip?.code ?? "-"}</span>
        {chip && <span className={cn("flex h-5 min-w-7 items-center justify-center rounded-md px-1 text-[10px] font-bold leading-none", chip.cls)}>{chip.code}</span>}
      </div>

      <div className="min-w-0 flex-1">
        {worked ? (
          <>
            <div className="flex flex-wrap gap-x-6 gap-y-0.5 text-[13.5px] font-semibold">
              <span>In: {timeOf(d.clockIn)}</span>
              <span>Out: {timeOf(d.clockOut)}</span>
            </div>
            <div className="mt-1 flex flex-wrap gap-x-6 gap-y-0.5 text-[12px] text-muted-foreground">
              <span>LI Hrs: {d.lateByMinutes ? hhmm(d.lateByMinutes) : "N/A"}</span>
              <span>EO Hrs: {d.earlyByMinutes ? hhmm(d.earlyByMinutes) : "N/A"}</span>
            </div>
          </>
        ) : (
          <p className="text-[13.5px] font-semibold text-muted-foreground">{chip?.title ?? d.kind}</p>
        )}
      </div>

      <div className="shrink-0 text-right">
        <p className="font-display text-[24px] leading-none tabular-nums">{Number(d.date.slice(8, 10))}</p>
        <p className="text-[13px] font-semibold text-muted-foreground">{d.weekday}</p>
      </div>
    </div>
  );
}
