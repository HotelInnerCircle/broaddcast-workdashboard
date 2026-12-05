import { redirect } from "next/navigation";
import { requirePageSession } from "@/lib/auth/context";
import { connectDB } from "@/lib/db/connect";
import { groupOverview } from "@/services/membershipService";
import { PageHeader } from "@/components/ui/page-header";
import { GroupOverview, type GroupCompany } from "@/components/dashboard/group-overview";
import { ROLE_HOME } from "@/types";

export const metadata = { title: "Group overview" };

/** All your companies on one screen (A-group). Only exists for people who are in more than one. */
export default async function GroupPage() {
  const ctx = await requirePageSession();
  if (!ctx.companyId) redirect(ROLE_HOME[ctx.role]);
  await connectDB();
  let companies: GroupCompany[];
  try {
    companies = (await groupOverview(ctx as typeof ctx & { companyId: string })) as GroupCompany[];
  } catch {
    redirect(ROLE_HOME[ctx.role]);
  }
  return (
    <>
      <PageHeader title="Group overview" description="Every company you oversee: who is in, and what is waiting on you in each." />
      <GroupOverview companies={companies} />
    </>
  );
}
