import assert from "node:assert/strict";
import test from "node:test";
import { buildSync } from "esbuild";

async function load(entry) {
  const code = buildSync({ entryPoints: [entry], bundle: true, write: false, format: "esm", platform: "node" }).outputFiles[0].text;
  return import("data:text/javascript;base64," + Buffer.from(code).toString("base64"));
}
const { selectDue, groupByOwner, daysListed, signRenewToken, verifyRenewToken, LISTING_MAX_DAYS } = await load("server/listingExpiry.ts");
const { renderListingRenewalEmail } = await load("server/listingRenewalEmail.ts");

const DAY = 24 * 60 * 60 * 1000;
const NOW = Date.UTC(2026, 11, 3);
const ago = (days) => new Date(NOW - days * DAY).toISOString();
const horse = (id, days, owner = 1, name = `Horse ${id}`) => ({ id, name, owner_id: owner, created_at: ago(days) });

test("a listing is due at 90 days, and not before", () => {
  const due = selectDue([horse(1, 89), horse(2, 90), horse(3, 200)], [], NOW);
  assert.deepEqual(due.map(d => d.horse.id), [3, 2]); // oldest first
  assert.equal(LISTING_MAX_DAYS, 90);
});

test("renewing restarts the clock, but an older renewal never shortens it", () => {
  const h = horse(1, 200);
  assert.equal(daysListed(h, { horse_id: 1, renewed_at: ago(10) }, NOW), 10);
  assert.equal(selectDue([h], [{ horse_id: 1, renewed_at: ago(10) }], NOW).length, 0);
  assert.equal(daysListed(h, { horse_id: 1, renewed_at: ago(500) }, NOW), 200);
});

test("a horse without a usable date is never flagged", () => {
  assert.equal(selectDue([{ id: 1, name: "x", owner_id: 1, created_at: null }], [], NOW).length, 0);
  assert.equal(selectDue([{ id: 1, name: "x", owner_id: 1, created_at: "garbage" }], [], NOW).length, 0);
});

test("nobody is reminded about the same horse twice in a week", () => {
  const h = horse(1, 100);
  assert.equal(selectDue([h], [{ horse_id: 1, last_notice_at: ago(3) }], NOW, { skipRecentlyNoticed: true }).length, 0);
  assert.equal(selectDue([h], [{ horse_id: 1, last_notice_at: ago(8) }], NOW, { skipRecentlyNoticed: true }).length, 1);
  assert.equal(selectDue([h], [{ horse_id: 1, last_notice_at: ago(3) }], NOW).length, 1); // still counted as due
});

test("each owner is grouped so they get one email for all their horses", () => {
  const groups = groupByOwner(selectDue([horse(1, 100, 7), horse(2, 120, 7), horse(3, 95, 8)], [], NOW));
  assert.equal(groups.size, 2);
  assert.equal(groups.get(7).length, 2);
});

test("renew links work only for their horse, until they expire, and cannot be forged", () => {
  const secret = "test-secret";
  const token = signRenewToken(42, secret, NOW);
  assert.equal(verifyRenewToken(token, secret, NOW + DAY), 42);
  assert.equal(verifyRenewToken(token, "other-secret", NOW), null);
  assert.equal(verifyRenewToken(token, secret, NOW + 61 * DAY), null);
  const [payload] = token.split(".");
  const forged = Buffer.from(`43.${NOW + 10 * DAY}`).toString("base64url") + "." + token.split(".")[1];
  assert.equal(verifyRenewToken(forged, secret, NOW), null);
  assert.equal(verifyRenewToken(`${payload}.`, secret, NOW), null);
  assert.equal(verifyRenewToken(undefined, secret, NOW), null);
  assert.equal(verifyRenewToken(token, "", NOW), null);
});

test("the reminder email is clear, safe and in house style", () => {
  const one = renderListingRenewalEmail({ name: "Sam", listings: [{ name: "Kiki", days: 100, renewUrl: "https://prohorsematch.com/api/listing/renew?token=abc" }], unsubscribeUrl: "https://prohorsematch.com/unsubscribe?email=x" });
  assert.equal(one.subject, "Is Kiki still for sale?");
  const many = renderListingRenewalEmail({ listings: [{ name: "A", days: 91, renewUrl: "u1" }, { name: "B", days: 99, renewUrl: "u2" }], unsubscribeUrl: "x" });
  assert.equal(many.subject, "Are your Pro Horse Match listings still for sale?");
  assert.ok(many.html.includes("Hi there,") && many.html.includes("u1") && many.html.includes("u2"));
  const evil = renderListingRenewalEmail({ name: "<b>x</b>", listings: [{ name: "<script>alert(1)</script>", days: 95, renewUrl: "u" }], unsubscribeUrl: "x" });
  assert.ok(!evil.html.includes("<script>alert") && !evil.html.includes("<b>x</b>"));
  for (const body of [one.html, one.text, one.subject, many.html, many.text]) {
    assert.ok(!body.includes("—"), "em dash found");
    assert.ok(!/\p{Extended_Pictographic}/u.test(body), "emoji found");
    assert.ok(!/price|\$\d/i.test(body), "price mentioned");
  }
  assert.ok(one.html.includes("Unsubscribe") && one.html.includes("Yes, still for sale"));
});
