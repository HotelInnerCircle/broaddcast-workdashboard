import Link from "next/link";
import { cn } from "@/lib/utils/cn";
import type { DecisionsWaiting } from "@/services/dashboardService";

/**
 * What is waiting on this person's decision (A83 / A120 / A130).
 *
 * HR's day is mostly approvals, and until this card existed their dashboard
 * said who was working but not what was waiting on *them*: a swipe taken off
 * site sat at the HR step, a leave request sat pending, an enrolled face sat
 * unapproved - each on a screen HR had to think to open. This is the queue, on
 * the screen they open first, and every number is a link into the place where
 * it is settled.
 *
 * The counts come from the same filters those screens use, so this card and
 * the list behind each number can never disagree.
 */
export function DecisionsWaitingCard({ waiting, className }: { waiting: DecisionsWaiting; className?: string }) {
  const cells = [
    { label: "Swipes to approve", value: waiting.swipes, href: "/attendance/swipes" },
    { label: "Leave to decide", value: waiting.leave, href: "/leave" },
    { label: "Advances asked", value: waiting.advances, href: "/payroll/advances" },
    { label: "Faces to approve", value: waiting.faces, href: "/settings?tab=face" },
    { label: "Payslips missing", value: waiting.payslipsMissing, href: "/payroll/payslips", hint: waiting.periodLabel },
  ];
  const total = waiting.swipes + waiting.leave + waiting.advances + waiting.faces;

  return (
    <div className={cn("rounded-[22px] bg-card p-4 shadow-card ring-1 ring-border/50", className)}>
      <div className="flex items-baseline justify-between gap-2">
        <h2 className="font-display text-[19px]">Waiting on you</h2>
        {/* The Today card answers at a glance from its header; this one should too. */}
        {total === 0
          ? <span className="text-[12px] font-semibold text-muted-foreground">Nothing needs a decision</span>
          : <span className="text-[12px] font-semibold text-tile-warning-fg">{total} decision{total === 1 ? "" : "s"} to make</span>}
      </div>

      <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-5">
        {cells.map((c) => (
          <Link
            key={c.label}
            href={c.href}
            className={cn(
              "rounded-2xl px-2 py-2.5 text-center transition-colors",
              c.value > 0 ? "bg-warning-soft text-tile-warning-fg hover:opacity-85" : "bg-muted hover:bg-muted/70",
            )}
          >
            <span className="block font-display text-[22px] leading-none tabular-nums">{c.value}</span>
            <span className="mt-1 block text-[10.5px] font-semibold leading-tight">{c.label}</span>
            {c.hint && <span className="block text-[10px] leading-tight text-muted-foreground">{c.hint}</span>}
          </Link>
        ))}
      </div>
    </div>
  );
}
