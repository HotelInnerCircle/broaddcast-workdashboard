import { AttendanceSwipe } from "@/models/AttendanceSwipe";
import { unscopedOptions } from "@/lib/db/scoped";
import { storage } from "@/lib/storage";
import { env } from "@/lib/env";

/**
 * Swipe photographs age out; the swipes themselves stay.
 *
 * A swipe selfie is biometric-adjacent personal data with one purpose: letting
 * somebody check, soon after the fact, that the right person clocked in. Months
 * later that purpose is spent, and data-protection law (GDPR storage
 * limitation, India's DPDP) says spent data goes. The attendance record - the
 * times, the day, the decisions - is payroll history and is kept; only the
 * picture is deleted, and the row is marked so the UI can say "photo expired"
 * rather than showing a broken image.
 *
 * Retention defaults to 180 days and is set per deployment with
 * SWIPE_PHOTO_RETENTION_DAYS. Batched to 200 per sweep so a first run over
 * years of photos does not hammer the storage API; the next sweeps catch up.
 */
export async function purgeExpiredSwipePhotos(): Promise<{ purged: number }> {
  const days = Number(env.SWIPE_PHOTO_RETENTION_DAYS ?? 180);
  if (!Number.isFinite(days) || days <= 0) return { purged: 0 }; // 0 or junk = retention off
  const cutoff = new Date(Date.now() - days * 86_400_000);
  // Maintenance across every tenant, like the auto-close job: opted out explicitly.
  const rows = await AttendanceSwipe.find({ at: { $lt: cutoff }, photoKey: { $ne: null } })
    .select("photoKey").limit(200).setOptions(unscopedOptions).lean();
  let purged = 0;
  for (const row of rows) {
    const key = row.photoKey as string | null;
    if (key) {
      // The key is cleared only after the delete succeeds, so a storage hiccup
      // is retried on the next sweep instead of orphaning the file forever.
      const deleted = await storage().delete(key).then(() => true).catch(() => false);
      if (!deleted) continue;
    }
    await AttendanceSwipe.updateOne({ _id: row._id }, { $set: { photoKey: null } }).setOptions(unscopedOptions);
    purged++;
  }
  return { purged };
}
