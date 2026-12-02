// Renewal dates and "we already reminded them" dates for each listing.
// Kept in its own small table (created on first use, additive only) so the live horses table is never altered.
import { sql } from "drizzle-orm";
import { db } from "./db";
import type { RenewalRow } from "./listingExpiry";

let ready: Promise<void> | null = null;

export function ensureRenewalTable(): Promise<void> {
  if (!ready) {
    ready = db
      .execute(sql`CREATE TABLE IF NOT EXISTS listing_renewals (
        horse_id integer PRIMARY KEY,
        renewed_at timestamptz,
        last_notice_at timestamptz,
        notice_count integer NOT NULL DEFAULT 0
      )`)
      .then(() => undefined)
      .catch((error) => { ready = null; throw error; });
  }
  return ready;
}

export async function getRenewals(): Promise<RenewalRow[]> {
  await ensureRenewalTable();
  const result: any = await db.execute(sql`SELECT horse_id, renewed_at, last_notice_at FROM listing_renewals`);
  return (result.rows ?? []) as RenewalRow[];
}

export async function renewListing(horseId: number): Promise<void> {
  await ensureRenewalTable();
  await db.execute(sql`INSERT INTO listing_renewals (horse_id, renewed_at, notice_count) VALUES (${horseId}, now(), 0)
    ON CONFLICT (horse_id) DO UPDATE SET renewed_at = now(), notice_count = 0, last_notice_at = NULL`);
}

export async function markNoticed(horseId: number): Promise<void> {
  await ensureRenewalTable();
  await db.execute(sql`INSERT INTO listing_renewals (horse_id, last_notice_at, notice_count) VALUES (${horseId}, now(), 1)
    ON CONFLICT (horse_id) DO UPDATE SET last_notice_at = now(), notice_count = listing_renewals.notice_count + 1`);
}

// Gives the reminder back if the email could not be sent, so it is tried again next time.
export async function unmarkNoticed(horseId: number): Promise<void> {
  await db.execute(sql`UPDATE listing_renewals SET last_notice_at = NULL, notice_count = GREATEST(notice_count - 1, 0) WHERE horse_id = ${horseId}`);
}
