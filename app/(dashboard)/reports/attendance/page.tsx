import { redirect } from "next/navigation";
import { requirePagePermission } from "@/lib/auth/context";
import { AttendanceReportView } from "@/components/reports/report-views";

export const metadata = { title: "Attendance report" };

export default async function Page() {
  const ctx = await requirePagePermission("reports", "view");
  // A147: an employee's attendance report is their own rows a second time.
  if (ctx.role === "EMPLOYEE") redirect("/attendance");
  return <AttendanceReportView />;
}
