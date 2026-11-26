// Hands out short-lived logins for a video relay (Vercel serverless function). Video chat normally links phones
// directly; some networks (many cellular carriers, other countries) block that, and the video never shows.
// A relay passes the video along instead. This uses Cloudflare's TURN relay: the key id and token are private
// Vercel settings (CF_TURN_KEY_ID, CF_TURN_API_TOKEN), never in the code. Without them it says "not set up"
// and video tries the direct link only, as before.
export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  // Trimmed: a space or line break pasted along with a code would make Cloudflare refuse it.
  const CF_TURN_KEY_ID = process.env.CF_TURN_KEY_ID?.trim();
  const CF_TURN_API_TOKEN = process.env.CF_TURN_API_TOKEN?.trim();
  if (!CF_TURN_KEY_ID || !CF_TURN_API_TOKEN) { res.status(503).json({ error: 'Relay is not set up' }); return; }
  try {
    const r = await fetch(`https://rtc.live.cloudflare.com/v1/turn/keys/${encodeURIComponent(CF_TURN_KEY_ID)}/credentials/generate-ice-servers`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${CF_TURN_API_TOKEN}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ ttl: 6 * 60 * 60 }), // good for one long game night
    });
    // Cloudflare's answer code says what's wrong (401/403: the API token; 404: the key id), never the keys themselves.
    if (!r.ok) { res.status(502).json({ error: 'Relay refused', status: r.status, hint: r.status === 404 ? 'check CF_TURN_KEY_ID' : r.status === 401 || r.status === 403 ? 'check CF_TURN_API_TOKEN' : undefined }); return; }
    const data = await r.json();
    const list = Array.isArray(data.iceServers) ? data.iceServers : data.iceServers ? [data.iceServers] : [];
    res.status(200).json({ iceServers: list });
  } catch {
    res.status(502).json({ error: 'Relay unreachable' });
  }
}
