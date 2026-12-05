"use client";
import { useCallback, useEffect, useState } from "react";
import { HandCoins } from "lucide-react";
import { toast } from "sonner";
import { api, ClientApiError } from "@/lib/api/client";
import { cn } from "@/lib/utils/cn";

/** Same shell as the profile's Section - local, because importing it back from profile-details would be an import cycle. */
function Section({ title, action, children }: { title: string; action?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section>
      <div className="mb-1.5 flex items-center justify-between px-1">
        <h2 className="text-[11px] font-bold tracking-wide text-muted-foreground">{title}</h2>
        {action}
      </div>
      <div className="overflow-hidden rounded-2xl bg-card shadow-card ring-1 ring-border/50">{children}</div>
    </section>
  );
}

interface Advance { id: string; amount: number; reason: string | null; status: string; decisionNote: string | null; createdAt: string; settledPeriod: string | null }

const rupees = (n: number) => `₹${n.toLocaleString("en-IN")}`;
const INPUT = "w-full rounded-xl bg-muted px-3 py-2 text-[13.5px] outline-none ring-1 ring-transparent focus:ring-primary";
const STATUS: Record<string, string> = {
  PENDING: "bg-warning-soft text-tile-warning-fg",
  APPROVED: "bg-success-soft text-tile-success-fg",
  REJECTED: "bg-danger-soft text-tile-danger-fg",
};

/**
 * Asking for a salary advance, from the profile (A144). The ask goes straight
 * to payroll (HR and the admin); the decision comes back here and as a
 * notification. One open request at a time - the server refuses a second.
 */
export function AdvanceCard() {
  const [rows, setRows] = useState<Advance[]>([]);
  const [asking, setAsking] = useState(false);
  const [amount, setAmount] = useState("");
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => {
    void api<Advance[]>("/api/advances").then(setRows).catch(() => setRows([]));
  }, []);
  useEffect(load, [load]);

  const pending = rows.some((r) => r.status === "PENDING");

  const submit = async () => {
    const n = Math.round(Number(amount));
    if (!n || n < 1) { toast.error("Enter an amount"); return; }
    setBusy(true);
    try {
      await api("/api/advances", { method: "POST", json: { amount: n, reason: reason.trim() || null } });
      toast.success("Sent to payroll - you will hear back here");
      setAsking(false); setAmount(""); setReason("");
      load();
    } catch (e) { toast.error(e instanceof ClientApiError ? e.message : "Could not send the request"); }
    finally { setBusy(false); }
  };

  const cancel = async (r: Advance) => {
    setBusy(true);
    try {
      await api(`/api/advances/${r.id}`, { method: "DELETE" });
      toast.success("Request withdrawn");
      load();
    } catch (e) { toast.error(e instanceof ClientApiError ? e.message : "Could not withdraw it"); }
    finally { setBusy(false); }
  };

  return (
    <Section
      title="SALARY ADVANCE"
      action={!asking && !pending ? (
        <button type="button" onClick={() => setAsking(true)} className="flex items-center gap-1 text-[12px] font-semibold text-primary">
          <HandCoins className="size-3.5" />Request
        </button>
      ) : undefined}
    >
      {asking && (
        <div className="space-y-3 border-b border-border p-4">
          <label className="block text-[12px] font-semibold">Amount (whole rupees)
            <input type="number" inputMode="numeric" min={1} placeholder="e.g. 5000" className={cn(INPUT, "mt-1")} value={amount} onChange={(e) => setAmount(e.target.value)} />
          </label>
          <label className="block text-[12px] font-semibold">Reason (optional)
            <textarea rows={2} placeholder="e.g. medical expense" className={cn(INPUT, "mt-1 resize-none")} value={reason} onChange={(e) => setReason(e.target.value)} />
          </label>
          <div className="flex justify-end gap-3">
            <button type="button" disabled={busy} onClick={() => setAsking(false)} className="text-[12px] font-semibold text-muted-foreground">Cancel</button>
            <button type="button" disabled={busy} onClick={() => void submit()} className="rounded-full bg-primary px-4 py-1.5 text-[12px] font-semibold text-primary-foreground">{busy ? "Sending..." : "Send to payroll"}</button>
          </div>
        </div>
      )}

      {rows.length === 0 && !asking ? (
        <p className="px-4 py-3 text-[12.5px] text-muted-foreground">Need part of your salary early? Ask here - it goes straight to payroll, and the deduction shows on your payslip.</p>
      ) : (
        rows.slice(0, 5).map((r) => (
          <div key={r.id} className="flex items-center gap-3 border-b border-border px-4 py-3 last:border-0">
            <div className="min-w-0 flex-1">
              <p className="text-[14px] font-semibold tabular-nums">{rupees(r.amount)}</p>
              <p className="truncate text-[12px] text-muted-foreground">
                {new Date(r.createdAt).toLocaleDateString(undefined, { day: "numeric", month: "short" })}
                {r.reason ? ` - ${r.reason}` : ""}
                {r.status === "REJECTED" && r.decisionNote ? ` - "${r.decisionNote}"` : ""}
                {r.status === "APPROVED" && r.settledPeriod ? ` - deducted on your ${r.settledPeriod} payslip` : ""}
              </p>
              {/* Changed your mind? Only while nobody has decided it. */}
              {r.status === "PENDING" && (
                <button type="button" disabled={busy} onClick={() => void cancel(r)} className="mt-0.5 text-[11.5px] font-semibold text-muted-foreground underline-offset-2 hover:underline">
                  Withdraw
                </button>
              )}
            </div>
            <span className={cn("shrink-0 rounded-full px-2.5 py-1 text-[11px] font-semibold", STATUS[r.status] ?? STATUS.PENDING)}>
              {r.status[0] + r.status.slice(1).toLowerCase()}
            </span>
          </div>
        ))
      )}
    </Section>
  );
}
