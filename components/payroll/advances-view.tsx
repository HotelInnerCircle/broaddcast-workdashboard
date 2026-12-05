"use client";
import { useCallback, useEffect, useState } from "react";
import { Check, HandCoins, X } from "lucide-react";
import { toast } from "sonner";
import { api, ClientApiError } from "@/lib/api/client";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { cn } from "@/lib/utils/cn";

interface Advance { id: string; userId: string; userName: string; amount: number; reason: string | null; status: string; decisionNote: string | null; decidedAt: string | null; createdAt: string }

const rupees = (n: number) => `₹${n.toLocaleString("en-IN")}`;
const when = (iso: string) => new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });

/**
 * The advances queue (A144): payroll says yes or no, with a note the person
 * reads. An approved amount is then entered as the Advance deduction when that
 * month's payslip is generated - the decision here is the record, the payslip
 * is the money.
 */
export function AdvancesView() {
  const [tab, setTab] = useState("pending");
  const [rows, setRows] = useState<Advance[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [notes, setNotes] = useState<Record<string, string>>({});

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const q = tab === "pending" ? "?all=true&status=PENDING" : "?all=true";
      setRows(await api<Advance[]>(`/api/advances${q}`, { fresh: true }));
    } catch { setRows([]); } finally { setLoading(false); }
  }, [tab]);
  useEffect(() => { void load(); }, [load]);

  const decide = async (r: Advance, decision: "APPROVED" | "REJECTED") => {
    setBusy(r.id);
    try {
      await api(`/api/advances/${r.id}/decision`, { method: "POST", json: { decision, note: notes[r.id]?.trim() || null } });
      toast.success(decision === "APPROVED" ? `Approved - enter ${rupees(r.amount)} as the Advance deduction when you run ${r.userName}'s payslip` : "Declined");
      void load();
    } catch (e) {
      toast.error(e instanceof ClientApiError ? e.message : "Could not record the decision");
    } finally { setBusy(null); }
  };

  return (
    <div className="space-y-4">
      <Tabs value={tab} onValueChange={setTab}>
        <TabsList>
          <TabsTrigger value="pending">Waiting</TabsTrigger>
          <TabsTrigger value="all">Everything</TabsTrigger>
        </TabsList>
      </Tabs>

      {loading ? <p className="py-10 text-center text-sm text-muted-foreground">Loading...</p>
        : rows.length === 0 ? (
          <Card><CardContent className="p-0">
            <EmptyState icon={HandCoins} title={tab === "pending" ? "No advances waiting" : "No advance requests yet"}
              description="When somebody asks for a salary advance from their profile, it lands here." className="py-10" />
          </CardContent></Card>
        ) : (
          <div className="grid gap-4 lg:grid-cols-2">
            {rows.map((r) => (
              <Card key={r.id}>
                <CardContent className="p-4">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="truncate text-[15px] font-semibold">{r.userName}</p>
                      <p className="mt-0.5 text-[12.5px] text-muted-foreground">asked {when(r.createdAt)}</p>
                    </div>
                    <p className="shrink-0 font-display text-[24px] tabular-nums">{rupees(r.amount)}</p>
                  </div>
                  {r.reason && <p className="mt-2 rounded-xl bg-muted/50 px-3 py-2 text-[13px]">&ldquo;{r.reason}&rdquo;</p>}

                  {r.status === "PENDING" ? (
                    <>
                      <input
                        placeholder="Note for them (optional) - e.g. recovered over two months"
                        className="mt-3 w-full rounded-xl bg-muted px-3 py-2 text-[13px] outline-none ring-1 ring-transparent focus:ring-primary"
                        value={notes[r.id] ?? ""}
                        onChange={(e) => setNotes((n) => ({ ...n, [r.id]: e.target.value }))}
                      />
                      <div className="mt-3 grid grid-cols-2 gap-2">
                        <Button size="sm" variant="outline" disabled={busy === r.id} onClick={() => void decide(r, "REJECTED")}><X className="size-4" />Decline</Button>
                        <Button size="sm" disabled={busy === r.id} onClick={() => void decide(r, "APPROVED")}><Check className="size-4" />Approve</Button>
                      </div>
                    </>
                  ) : (
                    <p className={cn("mt-3 inline-block rounded-full px-2.5 py-1 text-[11px] font-bold",
                      r.status === "APPROVED" ? "bg-success-soft text-tile-success-fg" : "bg-danger-soft text-tile-danger-fg")}>
                      {r.status[0] + r.status.slice(1).toLowerCase()}{r.decidedAt ? ` - ${when(r.decidedAt)}` : ""}
                    </p>
                  )}
                </CardContent>
              </Card>
            ))}
          </div>
        )}
    </div>
  );
}
