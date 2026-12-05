import { requirePagePermission } from "@/lib/auth/context";
import { PageHeader } from "@/components/ui/page-header";
import { AdvancesView } from "@/components/payroll/advances-view";

export const metadata = { title: "Salary advances" };

/** The advances queue (A144): payroll-only, like everything else about money. */
export default async function AdvancesPage() {
  await requirePagePermission("payslips", "update");
  return (
    <>
      <PageHeader title="Salary advances" description="Requests from your people. Approving one is the record - the deduction itself goes on the payslip when you generate it." />
      <AdvancesView />
    </>
  );
}
