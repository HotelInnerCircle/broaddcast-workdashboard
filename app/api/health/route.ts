import { route } from "@/lib/api/handler";
import { ok } from "@/lib/api/response";

/**
 * Liveness only. This is unauthenticated, so it says the process answers and
 * nothing else: reporting the database's connection state here handed anybody
 * on the internet a live read of our internals - and a monitor that needs the
 * DB checked can watch any real endpoint, all of which touch it.
 */
export const GET = route(async () => ok({ status: "ok", time: new Date().toISOString() }));
