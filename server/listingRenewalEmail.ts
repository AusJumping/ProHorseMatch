// "Is your horse still for sale?" email. Wording follows the house style: plain, warm, no emojis or dashes.
import { SITE_URL, CONTACT_EMAIL, escapeHtml } from "./appLaunchEmail";

export type RenewalEmailListing = { name: string; days: number; renewUrl: string };

export function renderListingRenewalEmail(params: {
  name?: string;
  listings: RenewalEmailListing[];
  unsubscribeUrl: string;
}): { subject: string; html: string; text: string } {
  const many = params.listings.length > 1;
  const subject = many
    ? "Are your Pro Horse Match listings still for sale?"
    : `Is ${params.listings[0].name} still for sale?`;
  const hello = params.name ? `Hi ${escapeHtml(params.name)},` : "Hi there,";
  const helloText = params.name ? `Hi ${params.name},` : "Hi there,";
  const p = "font-size:16px;line-height:1.7;margin:0 0 18px 0;";
  const intro = many
    ? "These horses have been listed on Pro Horse Match for more than 3 months. To keep the site up to date for buyers, we ask sellers to confirm every 3 months that a horse is still for sale."
    : "Your listing has been on Pro Horse Match for more than 3 months. To keep the site up to date for buyers, we ask sellers to confirm every 3 months that a horse is still for sale.";

  const cards = params.listings.map(l => `
    <div style="border:1px solid #e8e3d3;border-radius:8px;padding:20px;margin:0 0 16px 0;">
      <div style="font-size:18px;font-weight:700;margin:0 0 4px 0;">${escapeHtml(l.name)}</div>
      <div style="font-size:14px;color:#6f6a5f;margin:0 0 16px 0;">Listed for ${l.days} days</div>
      <a href="${escapeHtml(l.renewUrl)}" style="background:#cdac6e;color:#2b2b2b;padding:13px 26px;text-decoration:none;border-radius:6px;font-weight:700;font-size:15px;display:inline-block;">Yes, still for sale</a>
    </div>`).join("");

  const html = `<!doctype html>
<html>
<body style="margin:0;padding:0;background:#f4f2ec;">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;color:#f4f2ec;">One tap keeps your listing up for another 3 months.</div>
<div style="max-width:600px;margin:0 auto;font-family:Arial,Helvetica,sans-serif;color:#2b2b2b;">
  <div style="background:#2b2b2b;padding:36px 30px;text-align:center;">
    <div style="color:#e4e2dd;font-size:28px;font-weight:700;letter-spacing:4px;">PRO HORSE MATCH</div>
  </div>
  <div style="background:#ffffff;padding:40px 32px;border-left:1px solid #e8e3d3;border-right:1px solid #e8e3d3;">
    <h1 style="margin:0 0 18px 0;font-size:26px;line-height:1.25;">${escapeHtml(subject)}</h1>
    <p style="${p}">${hello}</p>
    <p style="${p}">${intro}</p>
    ${cards}
    <p style="${p}">If a horse has sold, please remove it from <a href="${SITE_URL}/my-horses" style="color:#8a6f3c;">My Horses</a> so buyers do not enquire about a horse that is no longer available. Listings that are not renewed may be hidden from search.</p>
    <p style="${p}">If it has not sold, that is completely fine. One tap above keeps it up for another 3 months.</p>
    <p style="font-size:16px;line-height:1.7;margin:28px 0 0 0;"><strong>The Pro Horse Match team</strong></p>
  </div>
  <div style="padding:22px 30px;text-align:center;font-size:12px;line-height:1.6;color:#6f6a5f;">
    You are receiving this because you have a listing on Pro Horse Match. Questions? Write to <a href="mailto:${CONTACT_EMAIL}" style="color:#6f6a5f;">${CONTACT_EMAIL}</a>.<br>
    <a href="${escapeHtml(params.unsubscribeUrl)}" style="color:#6f6a5f;">Unsubscribe</a> from Pro Horse Match emails.
  </div>
</div>
</body>
</html>`;

  const text = `PRO HORSE MATCH

${subject}

${helloText}

${intro}

${params.listings.map(l => `${l.name} (listed for ${l.days} days)\nStill for sale? Tap to renew: ${l.renewUrl}`).join("\n\n")}

If a horse has sold, please remove it from My Horses (${SITE_URL}/my-horses) so buyers do not enquire about a horse that is no longer available. Listings that are not renewed may be hidden from search.

If it has not sold, that is completely fine. One tap above keeps it up for another 3 months.

The Pro Horse Match team

---
You are receiving this because you have a listing on Pro Horse Match. Questions? Write to ${CONTACT_EMAIL}.
Unsubscribe from Pro Horse Match emails: ${params.unsubscribeUrl}
`;
  return { subject, html, text };
}
