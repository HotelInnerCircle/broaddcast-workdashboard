import { redirect } from "next/navigation";
import { requirePagePermission } from "@/lib/auth/context";
import { PageHeader } from "@/components/ui/page-header";
import { LedgerView } from "@/components/reports/ledger-view";

export const metadata = { title: "Attendance ledger" };

/** A94: one person, one month, day by day - and what each day was worth. */
export default async function LedgerPage() {
  const ctx = await requirePagePermission("attendance", "view");
  // A147: the employee's own month lives on /attendance as calendar and list.
  if (ctx.role === "EMPLOYEE") redirect("/attendance");
  return (
    <>
      <PageHeader
        title="Attendance ledger"
        description="Every day of a month, what it counted as, and whether it earns pay."
      />
      {/* Everyone left after the employee redirect oversees other people. */}
      <LedgerView canPickPeople myUserId={ctx.userId} />
    </>
  );
}
