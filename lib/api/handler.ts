import type { NextRequest } from "next/server";
import { connectDB } from "@/lib/db/connect";
import { env } from "@/lib/env";
import { Errors } from "@/lib/api/errors";
import { errorResponse } from "./response";

type RouteCtx = { params: Promise<Record<string, string>> };
type Handler = (req: NextRequest, ctx: RouteCtx) => Promise<Response>;

const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

/*
 * CSRF for every mutation, in the one wrapper they all pass through.
 *
 * Sessions ride a SameSite=Lax cookie, which blocks the classic cross-site
 * form - but "Lax" still sends the cookie on top-level navigations, a sibling
 * subdomain counts as same-site, and parseBody accepts any Content-Type, so a
 * text/plain form could carry JSON. Browsers attach Origin to every cross-site
 * request (including Origin: null from sandboxed frames), so a present,
 * mismatched Origin is a forgery and is refused. A missing Origin is allowed:
 * curl, webhooks and server-to-server calls have no browser and no cookie jar
 * to abuse.
 *
 * A153: judged against the host the request actually arrived on, not only
 * against APP_URL. One deployment answers on several names - the custom
 * domain, the *.vercel.app alias, a preview build, a laptop on the LAN - and
 * measuring every mutation against a single configured name refused every
 * write on all the others: the live site returned "Cross-origin request
 * refused" for a perfectly ordinary daily report. Same-origin means the
 * Origin equals the host it was sent to, which is exactly what is compared
 * here, so nothing is given away: a forged request still carries the
 * attacker's own origin and can never equal ours.
 *
 * The forwarded headers are safe to trust for this one decision. A browser
 * writes Host itself and cannot be made to add x-forwarded-host to a
 * cross-site request (a custom header needs a CORS preflight we never
 * answer), and anything hand-rolling headers is not a browser and has no
 * cookie jar to ride. APP_URL stays allowed on top, so the desktop and
 * Android apps - which load that address through their own shell - are never
 * refused if a proxy rewrites the host on the way in.
 */
function originOf(url: string): string | null {
  try { return new URL(url).origin; } catch { return null; }
}

/** The origin this request was actually addressed to, behind whatever proxy. */
function selfOrigin(req: Request): string | null {
  const first = (v: string | null) => v?.split(",")[0]?.trim() || "";
  const host = first(req.headers.get("x-forwarded-host")) || first(req.headers.get("host"));
  if (!host) return null;
  const proto = first(req.headers.get("x-forwarded-proto")) || (req.url.startsWith("https:") ? "https" : "http");
  return originOf(`${proto}://${host}`);
}

export function crossOrigin(req: Request): boolean {
  if (SAFE_METHODS.has(req.method)) return false;
  const sent = req.headers.get("origin");
  if (!sent) return false;
  // An unparseable Origin - "null" from a sandboxed frame, or junk - is refused.
  const origin = originOf(sent);
  if (!origin) return true;
  if (origin === originOf(env.APP_URL)) return false;
  const self = selfOrigin(req);
  return self === null || origin !== self;
}

/** Wraps a route handler: ensures DB connection, refuses cross-origin mutations, maps thrown errors to the standard error shape. */
export function route(handler: Handler): Handler {
  return async (req, ctx) => {
    try {
      if (crossOrigin(req)) throw Errors.forbidden("Cross-origin request refused");
      await connectDB();
      return await handler(req, ctx);
    } catch (err) {
      return errorResponse(err);
    }
  };
}

/*
 * The *last* X-Forwarded-For entry, never the first. Each proxy appends the
 * address it saw, so the final entry is what our own proxy (Vercel, nginx)
 * observed - the first is whatever the client chose to put in the header.
 * Taking the first meant every IP-keyed rate limit could be reset by sending a
 * fresh fake IP per request, and audit rows recorded an attacker-chosen
 * address. x-real-ip wins when present: only the proxy itself sets it.
 */
export function clientIp(req: Request): string {
  const real = req.headers.get("x-real-ip");
  if (real) return real.trim();
  const fwd = req.headers.get("x-forwarded-for");
  if (fwd) {
    const parts = fwd.split(",");
    return parts[parts.length - 1].trim() || "unknown";
  }
  return "unknown";
}
