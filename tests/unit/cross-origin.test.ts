/**
 * The CSRF guard every mutation passes through (A153).
 *
 * It got this wrong in the direction that is easy to miss: judged against the
 * one configured APP_URL, it refused honest writes from every other name the
 * same deployment answers on - the *.vercel.app alias, a preview build - and
 * the live site said "Cross-origin request refused" for a daily report. So
 * both halves are pinned here: the ordinary write must get through on whatever
 * host it arrived at, and a forged one must still be refused.
 */
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { crossOrigin } from "@/lib/api/handler";

const post = (origin: string | null, headers: Record<string, string> = {}) =>
  new Request("https://app.example.com/api/daily-reports", {
    method: "POST",
    headers: { host: "app.example.com", ...(origin ? { origin } : {}), ...headers },
  });

describe("who may write", () => {
  const original = process.env.APP_URL;
  beforeAll(() => { process.env.APP_URL = "https://app.broaddcast.com"; });
  afterAll(() => { process.env.APP_URL = original; });

  it("lets a page write back to the host it was served from", () => {
    expect(crossOrigin(post("https://app.example.com"))).toBe(false);
  });

  it("lets the deployment's other names write - the bug that refused a daily report", () => {
    const req = new Request("https://ignored.local/api/daily-reports", {
      method: "POST",
      headers: {
        origin: "https://broaddcast-workdashboard.vercel.app",
        "x-forwarded-host": "broaddcast-workdashboard.vercel.app",
        "x-forwarded-proto": "https",
      },
    });
    expect(crossOrigin(req)).toBe(false);
  });

  it("still lets APP_URL through, for the apps that load it through their own shell", () => {
    expect(crossOrigin(post("https://app.broaddcast.com"))).toBe(false);
  });

  it("refuses another site posting to ours", () => {
    expect(crossOrigin(post("https://evil.example"))).toBe(true);
  });

  it("refuses a look-alike host", () => {
    expect(crossOrigin(post("https://app.example.com.evil.example"))).toBe(true);
  });

  it("refuses the same host on the wrong scheme or port", () => {
    expect(crossOrigin(post("http://app.example.com"))).toBe(true);
    expect(crossOrigin(post("https://app.example.com:8443"))).toBe(true);
  });

  it("refuses a sandboxed frame, which sends Origin: null", () => {
    expect(crossOrigin(post("null"))).toBe(true);
  });

  it("does not let a forged x-forwarded-host vouch for a foreign origin", () => {
    // Only a proxy can set this; a browser cannot add it to a cross-site
    // request. Pinned anyway: it must agree with the Origin, not replace it.
    expect(crossOrigin(post("https://evil.example", { "x-forwarded-host": "app.example.com" }))).toBe(true);
  });

  it("allows a request with no Origin at all - curl, a webhook, no cookie jar", () => {
    expect(crossOrigin(post(null))).toBe(false);
  });

  it("never stands in the way of reading", () => {
    const read = new Request("https://app.example.com/api/employees", {
      method: "GET",
      headers: { origin: "https://evil.example", host: "app.example.com" },
    });
    expect(crossOrigin(read)).toBe(false);
  });
});
