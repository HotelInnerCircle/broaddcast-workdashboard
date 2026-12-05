import bcrypt from "bcryptjs";

const COST = 12; // spec 3.2: bcrypt cost >= 12

export async function hashPassword(plain: string): Promise<string> {
  return bcrypt.hash(plain, COST);
}

/*
 * A real cost-12 hash of random bytes nobody knows. Comparing against it when
 * the account has no hash (or does not exist) makes the failure take as long
 * as a real wrong password, so response time stops revealing which emails are
 * registered. Returning false immediately was ~200ms faster for unknown users.
 */
const DUMMY_HASH = "$2b$12$BW38LTLujBn83M2aFE3TLOLNFAUHzAHwCsZTQ/hXR7AgJGYX0RVKa";

export async function verifyPassword(plain: string, hash: string | null | undefined): Promise<boolean> {
  if (!hash) {
    await bcrypt.compare(plain, DUMMY_HASH);
    return false;
  }
  return bcrypt.compare(plain, hash);
}
