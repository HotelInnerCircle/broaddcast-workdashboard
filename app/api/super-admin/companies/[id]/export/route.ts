import { route, clientIp } from "@/lib/api/handler";
import { requireRole } from "@/lib/auth/context";
import { exportCompany } from "@/services/superAdminService";

/**
 * Download a tenant's complete data as a JSON file - for a departing client,
 * or as the copy taken before an irreversible delete. Super admin only, and
 * audited as a cross-tenant read like every other one.
 */
export const GET = route(async (req, { params }) => {
  const ctx = await requireRole("SUPER_ADMIN");
  const { id } = await params;
  const dump = await exportCompany(ctx, id, clientIp(req));
  const name = String((dump.company as { slug?: string }).slug ?? id);
  return new Response(JSON.stringify(dump, null, 2), {
    headers: {
      "Content-Type": "application/json",
      "Content-Disposition": `attachment; filename="workpulse-export-${name}-${dump.exportedAt.slice(0, 10)}.json"`,
    },
  });
});
