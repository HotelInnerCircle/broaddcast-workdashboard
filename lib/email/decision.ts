import { User } from "@/models/User";
import { sendMail } from "@/lib/email";
import { decisionEmail } from "@/lib/email/templates";
import { env } from "@/lib/env";

/**
 * A decision was made about somebody who may not be looking at the app - leave
 * while they are away, money before payday - so it also goes to their inbox.
 *
 * Fire-and-forget on purpose: the decision is already saved and the in-app
 * notification already sent, and a down SMTP server must not turn a settled
 * approval into a 500. Honors the person's "email me" preference.
 */
export function emailDecision(userId: string, p: { headline: string; detail: string; path: string }): void {
  void (async () => {
    const u = await User.findById(userId).select("name email status archivedAt notificationPrefs").lean();
    if (!u?.email || u.archivedAt || u.status !== "active") return;
    if (u.notificationPrefs?.email === false) return;
    await sendMail({ to: u.email, ...decisionEmail({ name: u.name, headline: p.headline, detail: p.detail, link: `${env.APP_URL}${p.path}` }) });
  })().catch((err) => console.error("[email] decision mail failed:", err));
}
