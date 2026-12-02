// Listings stay up for 3 months. After that the owner is asked to confirm the horse is still for sale
// ("renew") or remove it. Pure functions only, so the rules can be tested.
import { createHmac, timingSafeEqual } from "node:crypto";

export const LISTING_MAX_DAYS = 90;
export const NOTICE_GAP_DAYS = 7; // never nag about the same horse more than once a week
const DAY = 24 * 60 * 60 * 1000;

type DateLike = Date | string | null | undefined;
export type ListingRow = { id: number; name: string; owner_id: number; created_at?: DateLike };
export type RenewalRow = { horse_id: number; renewed_at?: DateLike; last_notice_at?: DateLike };

function toTime(value: DateLike): number | null {
  if (!value) return null;
  const t = new Date(value).getTime();
  return Number.isNaN(t) ? null : t;
}

// A listing's clock starts at the later of "listed" and "last renewed".
export function listingStart(horse: ListingRow, renewal?: RenewalRow): number | null {
  const created = toTime(horse.created_at);
  const renewed = toTime(renewal?.renewed_at);
  if (created === null && renewed === null) return null;
  return Math.max(created ?? 0, renewed ?? 0);
}

export function daysListed(horse: ListingRow, renewal: RenewalRow | undefined, now: number): number | null {
  const start = listingStart(horse, renewal);
  return start === null ? null : Math.floor((now - start) / DAY);
}

export type DueListing<T extends ListingRow> = { horse: T; days: number; lastNoticeAt: number | null };

export function selectDue<T extends ListingRow>(
  horses: T[],
  renewals: RenewalRow[],
  now: number,
  options: { skipRecentlyNoticed?: boolean } = {},
): DueListing<T>[] {
  const byHorse = new Map(renewals.map(r => [r.horse_id, r]));
  const due: DueListing<T>[] = [];
  for (const horse of horses) {
    const renewal = byHorse.get(horse.id);
    const days = daysListed(horse, renewal, now);
    if (days === null || days < LISTING_MAX_DAYS) continue;
    const lastNoticeAt = toTime(renewal?.last_notice_at);
    if (options.skipRecentlyNoticed && lastNoticeAt !== null && now - lastNoticeAt < NOTICE_GAP_DAYS * DAY) continue;
    due.push({ horse, days, lastNoticeAt });
  }
  return due.sort((a, b) => b.days - a.days);
}

export function groupByOwner<T extends ListingRow>(due: DueListing<T>[]): Map<number, DueListing<T>[]> {
  const owners = new Map<number, DueListing<T>[]>();
  for (const item of due) {
    const list = owners.get(item.horse.owner_id) ?? [];
    list.push(item);
    owners.set(item.horse.owner_id, list);
  }
  return owners;
}

// ---- One-tap renew links (work without logging in, can only renew that one horse, expire after 60 days) ----
const TOKEN_LIFETIME = 60 * DAY;

function sign(payload: string, secret: string): string {
  return createHmac("sha256", secret).update(payload).digest("base64url");
}

export function signRenewToken(horseId: number, secret: string, now: number = Date.now()): string {
  const payload = Buffer.from(`${horseId}.${now + TOKEN_LIFETIME}`).toString("base64url");
  return `${payload}.${sign(payload, secret)}`;
}

export function verifyRenewToken(token: unknown, secret: string, now: number = Date.now()): number | null {
  if (typeof token !== "string" || !secret) return null;
  const [payload, signature, extra] = token.split(".");
  if (!payload || !signature || extra !== undefined) return null;
  const expected = Buffer.from(sign(payload, secret));
  const given = Buffer.from(signature);
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return null;
  const [id, expires] = Buffer.from(payload, "base64url").toString().split(".").map(Number);
  if (!Number.isInteger(id) || !Number.isFinite(expires) || expires < now) return null;
  return id;
}
