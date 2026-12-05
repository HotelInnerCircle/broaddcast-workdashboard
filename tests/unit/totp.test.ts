import { describe, it, expect, vi, afterEach } from "vitest";
import crypto from "crypto";
import { generateTotpSecret, verifyTotp, otpauthUrl } from "@/lib/auth/totp";

/**
 * The implementation is hand-rolled on node crypto, so it is held against the
 * published RFC 6238 vectors rather than against itself: a self-consistent
 * wrong algorithm would pass any round-trip test.
 */

// RFC 6238 Appendix B, SHA-1, ASCII secret "12345678901234567890"
// (the RFC lists 8-digit codes; ours are the last 6 of the same truncation).
const RFC_SECRET_B32 = "GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ";
const RFC_VECTORS: Array<[number, string]> = [
  [59_000, "287082"],
  [1_111_111_109_000, "081804"],
  [1_234_567_890_000, "005924"],
];

afterEach(() => vi.useRealTimers());

describe("verifyTotp against RFC 6238 vectors", () => {
  for (const [ms, code] of RFC_VECTORS) {
    it(`accepts ${code} at T=${ms / 1000}s and rejects a wrong code`, () => {
      vi.useFakeTimers({ now: ms });
      expect(verifyTotp(RFC_SECRET_B32, code)).toBe(true);
      expect(verifyTotp(RFC_SECRET_B32, "000000")).toBe(false);
    });
  }

  it("accepts the previous and next step (clock drift), not two steps away", () => {
    // 287082 is the code for step floor(59/30)=1, i.e. T in [30,60).
    vi.useFakeTimers();
    vi.setSystemTime(89_000); // one step later
    expect(verifyTotp(RFC_SECRET_B32, "287082")).toBe(true);
    vi.setSystemTime(29_000); // one step earlier
    expect(verifyTotp(RFC_SECRET_B32, "287082")).toBe(true);
    vi.setSystemTime(125_000); // two steps later
    expect(verifyTotp(RFC_SECRET_B32, "287082")).toBe(false);
  });

  it("tolerates spaces in the typed code and rejects junk", () => {
    vi.useFakeTimers({ now: 59_000 });
    expect(verifyTotp(RFC_SECRET_B32, "287 082")).toBe(true);
    expect(verifyTotp(RFC_SECRET_B32, "28708")).toBe(false);
    expect(verifyTotp(RFC_SECRET_B32, "abcdef")).toBe(false);
    expect(verifyTotp(RFC_SECRET_B32, "")).toBe(false);
  });

  it("rejects everything when the stored secret is empty or garbage", () => {
    expect(verifyTotp("", "123456")).toBe(false);
    expect(verifyTotp("!!!!", "123456")).toBe(false);
  });
});

describe("generateTotpSecret", () => {
  it("is 32 base32 characters and verifies its own codes", () => {
    const secret = generateTotpSecret();
    expect(secret).toMatch(/^[A-Z2-7]{32}$/);
    // Compute the current code independently and check verifyTotp agrees.
    const BASE32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
    const bytes: number[] = [];
    let bits = 0, value = 0;
    for (const ch of secret) { value = (value << 5) | BASE32.indexOf(ch); bits += 5; if (bits >= 8) { bytes.push((value >>> (bits - 8)) & 255); bits -= 8; } }
    const msg = Buffer.alloc(8);
    msg.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30_000)));
    const mac = crypto.createHmac("sha1", Buffer.from(bytes)).update(msg).digest();
    const off = mac[mac.length - 1] & 0xf;
    const code = String((((mac[off] & 0x7f) << 24) | (mac[off + 1] << 16) | (mac[off + 2] << 8) | mac[off + 3]) % 1_000_000).padStart(6, "0");
    expect(verifyTotp(secret, code)).toBe(true);
  });

  it("never repeats", () => {
    const seen = new Set(Array.from({ length: 50 }, generateTotpSecret));
    expect(seen.size).toBe(50);
  });
});

describe("otpauthUrl", () => {
  it("carries issuer, account and secret in the shape authenticator apps parse", () => {
    const url = otpauthUrl("pat@example.com", "ABCDEFGHABCDEFGHABCDEFGHABCDEFGH");
    expect(url).toBe("otpauth://totp/WorkPulse%3Apat%40example.com?secret=ABCDEFGHABCDEFGHABCDEFGHABCDEFGH&issuer=WorkPulse&algorithm=SHA1&digits=6&period=30");
  });
});
