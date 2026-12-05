import type { GatewaySection } from "@/components/dashboard/work-gateway";

/**
 * What the owner's reference has and this does not, named rather than left
 * out. A launcher that quietly omits things reads as a complete system, and
 * then somebody plans a month around a report nobody has written. Greyed and
 * unclickable is the honest version, and it doubles as the roadmap.
 *
 * One list, shared by every dashboard that shows a gateway. It lived inline on
 * the admin's page until the HR dashboard needed the same sections - and two
 * hand-written copies of a roadmap would disagree within a month.
 */
export const ROADMAP_SECTIONS: GatewaySection[] = [
  { label: "Assets & uniform", items: [],
    missing: ["Asset master", "Issue asset", "Issue branch asset", "Asset reports", "Issue ID card",
      "Uniform master", "Uniform issue", "Uniform pending"] },
  { label: "Statutory & books", items: [],
    missing: ["TDS details", "TDS monthly", "TDS challan", "PF statement", "ESI statement",
      "Salary heads", "Arrears", "Muster roll", "Full & final settlement", "Bank advice file"] },
  { label: "Memo & requests", items: [],
    missing: ["New joinee memo", "Expense memo", "Advance / penalty", "Indent request",
      "Work from home request", "Background verification"] },
  { label: "Swipe exceptions", items: [],
    missing: ["Joined vs first swipe", "Absent but marked present", "Active but absent",
      "Less work hours", "OD report"] },
];
