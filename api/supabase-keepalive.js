/**
 * Lightweight Supabase Keep-Alive endpoint triggered daily by Vercel Cron
 * (and backed up every 3 days by GitHub Actions) to prevent Supabase Free Tier
 * from auto-pausing after 7 days of database inactivity.
 */
export default async function handler(req, res) {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.status(405).json({ ok: false, error: 'Method not allowed' });
    return;
  }

  const supabaseUrl = String(
    process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL || ''
  ).replace(/\/+$/, '');
  const supabaseKey = String(
    process.env.VITE_SUPABASE_ANON_KEY || process.env.SUPABASE_ANON_KEY || ''
  );

  if (!supabaseUrl || !supabaseKey) {
    res.status(500).json({
      ok: false,
      error: 'Missing Supabase environment variables on server.',
    });
    return;
  }

  try {
    // Perform a tiny 1-row read so Postgres registers real DB activity
    const pingUrl = `${supabaseUrl}/rest/v1/pokemon?select=id&limit=1`;
    const response = await fetch(pingUrl, {
      method: 'GET',
      headers: {
        apikey: supabaseKey,
        Authorization: `Bearer ${supabaseKey}`,
        Accept: 'application/json',
      },
    });

    res.setHeader('Cache-Control', 'no-store, max-age=0');

    if (!response.ok) {
      res.status(502).json({
        ok: false,
        status: response.status,
        checkedAt: new Date().toISOString(),
      });
      return;
    }

    res.status(200).json({
      ok: true,
      status: response.status,
      checkedAt: new Date().toISOString(),
    });
  } catch (err) {
    res.status(502).json({
      ok: false,
      error: err?.message || 'Supabase keep-alive ping failed.',
      checkedAt: new Date().toISOString(),
    });
  }
}
