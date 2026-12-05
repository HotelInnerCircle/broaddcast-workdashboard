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
 * to abuse. The web, Android and desktop apps all load the deployed site, so
 * their Origin is APP_URL.
 */
function crossOrigin(req: NextRequest): boolean {
  if (SAFE_METHODS.has(req.method)) return false;
  const origin = req.headers.get("origin");
  if (!origin) return false;
  try { return new URL(origin).origin !== new URL(env.APP_URL).origin; } catch { return true; }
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
