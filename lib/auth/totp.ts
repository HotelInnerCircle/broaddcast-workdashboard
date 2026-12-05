import crypto from "crypto";

/**
 * TOTP (RFC 6238) on node's own crypto - no dependency, because the whole
 * algorithm is an HMAC and some arithmetic, and a supply-chain risk in the
 * second factor would defeat its purpose.
 *
 * SHA-1, 6 digits, 30-second steps: the parameters every authenticator app
 * assumes when the otpauth URL does not say otherwise, and several ignore the
 * URL even when it does.
 */

const BASE32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
const STEP_MS = 30_000;

export function generateTotpSecret(): string {
  const bytes = crypto.randomBytes(20);
  let bits = 0;
  let value = 0;
  let out = "";
  for (const byte of bytes) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      out += BASE32[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  return out; // 20 bytes -> exactly 32 characters, no padding needed
}

function base32Decode(secret: string): Buffer {
  const clean = secret.toUpperCase().replace(/[^A-Z2-7]/g, "");
  const bytes: number[] = [];
  let bits = 0;
  let value = 0;
  for (const ch of clean) {
    value = (value << 5) | BASE32.indexOf(ch);
    bits += 5;
    if (bits >= 8) {
      bytes.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  return Buffer.from(bytes);
}

function hotp(key: Buffer, counter: number): string {
  const msg = Buffer.alloc(8);
  msg.writeBigUInt64BE(BigInt(counter));
  const mac = crypto.createHmac("sha1", key).update(msg).digest();
  const offset = mac[mac.length - 1] & 0xf;
  const code = ((mac[offset] & 0x7f) << 24) | (mac[offset + 1] << 16) | (mac[offset + 2] << 8) | mac[offset + 3];
  return String(code % 1_000_000).padStart(6, "0");
}

/**
 * Accepts the current step and one on either side: clocks drift, and a code
 * typed in the last second of its window must not fail for network latency.
 */
export function verifyTotp(secret: string, code: string, window = 1): boolean {
  const supplied = code.replace(/\s+/g, "");
  if (!/^\d{6}$/.test(supplied)) return false;
  const key = base32Decode(secret);
  if (key.length === 0) return false;
  const step = Math.floor(Date.now() / STEP_MS);
  const given = Buffer.from(supplied);
  for (let i = -window; i <= window; i++) {
    const counter = step + i;
    if (counter < 0) continue; // the unsigned counter write would throw
    const expected = Buffer.from(hotp(key, counter));
    if (crypto.timingSafeEqual(expected, given)) return true;
  }
  return false;
}

/** What an authenticator app enrols from, shown as a QR code or tapped as a link. */
export function otpauthUrl(email: string, secret: string): string {
  const label = encodeURIComponent(`WorkPulse:${email}`);
  return `otpauth://totp/${label}?secret=${secret}&issuer=WorkPulse&algorithm=SHA1&digits=6&period=30`;
}
