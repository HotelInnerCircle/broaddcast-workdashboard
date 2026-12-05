import { Types } from "mongoose";
import { requirePageSession } from "@/lib/auth/context";
import { connectDB } from "@/lib/db/connect";
import { AppShell } from "@/components/layout/app-shell";
import { TwoFactorGate } from "@/components/settings/two-factor-gate";

export const dynamic = "force-dynamic";

/** Server-side session check for every dashboard route (spec 6.5), on top of the middleware gate. */
export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  const session = await requirePageSession();

  /*
   * The company's 2FA wall (A-2fa): when required, an admin or HR account
   * without an enrolled authenticator sees only the setup screen, whatever URL
   * they typed. Checked in the layout rather than middleware so it costs one
   * query, cannot be routed around, and cannot loop - the gate is rendered in
   * place, not redirected to.
   */
  if (session.companyId && (session.role === "COMPANY_ADMIN" || session.role === "HR")) {
    await connectDB();
    const { Company } = await import("@/models/Company");
    const { User } = await import("@/models/User");
    const [company, me] = await Promise.all([
      Company.findById(session.companyId).select("require2fa").lean(),
      User.findById(new Types.ObjectId(session.userId)).select("totpEnabled").lean(),
    ]);
    if (company?.require2fa && !me?.totpEnabled) {
      return <AppShell session={session}><TwoFactorGate /></AppShell>;
    }
  }

  return <AppShell session={session}>{children}</AppShell>;
}
