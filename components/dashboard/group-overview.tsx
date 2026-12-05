"use client";
import { useState } from "react";
import { ArrowRight, Building2, Home } from "lucide-react";
import { toast } from "sonner";
import { api, ClientApiError } from "@/lib/api/client";
import { cn } from "@/lib/utils/cn";

export interface GroupCompany {
  id: string;
  name: string;
  logoUrl: string | null;
  home: boolean;
  active: boolean;
  role: string;
  today: { headcount: number; onDuty: number; swiped: number; yetToSwipe: number; leave: number; late: number; isWorkingDay: boolean };
  waiting: { swipes: number; leave: number; advances: number; faces: number; payslipsMissing: number; periodLabel: string };
}

/**
 * The head HR's morning, on one screen (A-group): each company answered with
 * who is in and what is waiting, and one tap to step inside. The numbers come
 * from the same queries the company dashboards run, under the role held there.
 */
export function GroupOverview({ companies }: { companies: GroupCompany[] }) {
  const [busy, setBusy] = useState(false);

  const enter = async (c: GroupCompany) => {
    setBusy(true);
    try {
      if (!c.active) await api("/api/me/companies", { method: "POST", json: { companyId: c.home ? null : c.id } });
      window.location.assign("/");
    } catch (e) {
      toast.error(e instanceof ClientApiError ? e.message : "Could not switch company");
      setBusy(false);
    }
  };

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      {companies.map((c) => {
        const queue = c.waiting.swipes + c.waiting.leave + c.waiting.advances + c.waiting.faces;
        return (
          <div key={c.id} className="rounded-[22px] bg-card p-4 shadow-card ring-1 ring-border/50">
            <div className="flex items-center gap-3">
              <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-muted">
                {c.home ? <Home className="size-5 text-muted-foreground" /> : <Building2 className="size-5 text-muted-foreground" />}
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate font-display text-[18px]">{c.name}</p>
                <p className="text-[12px] text-muted-foreground">{c.home ? "Your company" : `You act here as ${c.role === "COMPANY_ADMIN" ? "Admin" : "HR"}`}</p>
              </div>
              <button
                type="button"
                disabled={busy}
                onClick={() => void enter(c)}
                className={cn("flex h-9 shrink-0 items-center gap-1.5 rounded-full px-4 text-[13px] font-semibold",
                  c.active ? "bg-muted text-muted-foreground" : "bg-primary text-primary-foreground hover:opacity-90")}
              >
                {c.active ? "You are here" : "Open"}{!c.active && <ArrowRight className="size-3.5" />}
              </button>
            </div>

            <dl className="mt-3 grid grid-cols-4 gap-2">
              <Cell label="On duty" value={c.today.onDuty} tone={c.today.onDuty > 0 ? "success" : "plain"} />
              <Cell label="Yet to swipe" value={c.today.yetToSwipe} tone={c.today.yetToSwipe > 0 ? "warning" : "plain"} />
              <Cell label="On leave" value={c.today.leave} tone="plain" />
              <Cell label="Waiting on you" value={queue} tone={queue > 0 ? "warning" : "plain"} />
            </dl>

            {queue > 0 && (
              <p className="mt-2.5 text-[12px] font-medium text-muted-foreground">
                {[
                  c.waiting.swipes > 0 ? `${c.waiting.swipes} swipe${c.waiting.swipes === 1 ? "" : "s"}` : null,
                  c.waiting.leave > 0 ? `${c.waiting.leave} leave` : null,
                  c.waiting.advances > 0 ? `${c.waiting.advances} advance${c.waiting.advances === 1 ? "" : "s"}` : null,
                  c.waiting.faces > 0 ? `${c.waiting.faces} face${c.waiting.faces === 1 ? "" : "s"}` : null,
                ].filter(Boolean).join(" - ")}
              </p>
            )}
          </div>
        );
      })}
    </div>
  );
}

function Cell({ label, value, tone }: { label: string; value: number; tone: "success" | "warning" | "plain" }) {
  return (
    <div className={cn("rounded-2xl px-2 py-2.5 text-center",
      tone === "success" ? "bg-success-soft text-tile-success-fg" : tone === "warning" ? "bg-warning-soft text-tile-warning-fg" : "bg-muted")}>
      <dd className="font-display text-[22px] leading-none tabular-nums">{value}</dd>
      <dt className="mt-1 text-[10.5px] font-semibold leading-tight">{label}</dt>
    </div>
  );
}
